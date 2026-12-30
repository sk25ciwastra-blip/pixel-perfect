import { receiptSeasonCode } from './year-end-pricing';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

// Older immutable LIVE snapshots omit day_mode. Read only the bound payment's
// transaction using the authenticated (RLS-scoped) client, after RPC authorization.
// Do not guess holidays or reconstruct season after a changed booking schedule.
export async function withVerifiedPos58Season(bound: Record<string, unknown>, client: SupabaseClient<Database>) {
  const raw=bound['receipt_snapshot'];
  if (!raw || typeof raw!=='object' || Array.isArray(raw)) return bound;
  const s=raw as Record<string,unknown>;
  const frozenSeason=s['day_mode']==='weekday'||s['day_mode']==='weekend';
  try {
    const paymentId=bound['payment_id'];
    if(typeof paymentId!=='string')return bound;
    const p=await client.from('payments').select('transaction_id').eq('id',paymentId).maybeSingle();
    if(p.error||!p.data?.transaction_id)return bound;
    const t=await client.from('transactions').select('transaction_number,day_mode,scheduled_check_in,started_at,created_at').eq('id',p.data.transaction_id).maybeSingle();
    if(t.error||!t.data||t.data.transaction_number!==bound['transaction_number'])return bound;
    const season=t.data.day_mode;
    if(season!=='weekday'&&season!=='weekend')return bound;
    const booked=s['transaction_type']==='BOOKING';
    const original=booked?s['scheduled_check_in']:s['actual_check_in'];
    const current=booked?t.data.scheduled_check_in:t.data.started_at;
    if(typeof original!=='string'||!current||!Number.isFinite(Date.parse(original))||Date.parse(original)!==Date.parse(current))return bound;
    return {...bound,receipt_snapshot:{...s,day_mode:frozenSeason?s['day_mode']:season,...(t.data.created_at?{verified_transaction_created_at:t.data.created_at}:{})}};
  } catch { return bound; } // Denied/unavailable enrichment must not consume another print request.
}

// The RPC authorizes the payment/actor/terminal first. Only a verified charge
// may use the server-only client for its exact operational event.
// Send the added enum only to an explicitly upgraded terminal. No changes to
// request schemas, pairing, signature, idempotency or legacy terminals.
function seasonForTerminal(bound: Record<string,unknown>, terminal: string) {
  const allowed=(process.env['POS58_NEW_YEAR_SEASON_TERMINALS']??'').split(',').map(x=>x.trim());
  const snapshot=bound['receipt_snapshot'];
  if(allowed.includes(terminal)&&snapshot&&typeof snapshot==='object'&&!Array.isArray(snapshot)&&receiptSeasonCode(snapshot as Record<string,unknown>)==='new_year') {
    return {...bound,receipt_snapshot:{...snapshot,day_mode:'new_year'}};
  }
  return bound;
}
async function completePos58Receipt(bound: Record<string, unknown>, client: SupabaseClient<Database>) {
  const prepared=await withVerifiedPos58Season(bound,client);
  const raw=prepared['receipt_snapshot'];
  if (!raw || typeof raw!=='object') return prepared;
  const payment=(raw as Record<string,unknown>)['current_payment'];
  if (!payment || typeof payment!=='object') return prepared;
  const charge=(payment as Record<string,unknown>)['charge_kind'];
  const transfer=(raw as Record<string,unknown>)['room_transfer_charge'];
  if (!charge && !(typeof transfer==='number' && transfer>0)) return prepared;
  const {withVerifiedPos58ChargeDetails,withVerifiedPos58OriginalRoom}=await import('./pos58-charge-details.server');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  return charge ? withVerifiedPos58ChargeDetails(prepared,supabaseAdmin) : withVerifiedPos58OriginalRoom(prepared,supabaseAdmin);
}

async function verifiedReceiptGroup(client:SupabaseClient<Database>, paymentId:string, groupPaymentIds?:string[]) {
  const {resolvePaymentReceiptGroups}=await import('./receipt-payment-groups.server');
  const normalized=paymentId.toLowerCase();
  const {groups,rows,charges}=await resolvePaymentReceiptGroups(client as unknown as SupabaseClient,[normalized]);
  const group=groups[0];
  if(groups.length!==1||!group||group.anchor!==normalized ||
    (group.paymentIds.length>1 && (!groupPaymentIds || groupPaymentIds.map(id=>id.toLowerCase()).join(',')!==group.paymentIds.join(','))) ||
    (groupPaymentIds && groupPaymentIds.map(id=>id.toLowerCase()).join(',')!==group.paymentIds.join(','))) {
    throw Error('Kelompok pembayaran berubah. Muat ulang aplikasi untuk mencetak satu bukti gabungan.');
  }
  const members=group.paymentIds.map(id=>rows.find(p=>p.id===id)!);
  const components=members.length>1 ? members.map(row=>({payment_id:row.id,method:row.method,amount:row.amount,created_at:row.created_at})) : undefined;
  return {components,stay:group.stay,members,charges};
}

type VerifiedGroup=Awaited<ReturnType<typeof verifiedReceiptGroup>>;
async function attachVerifiedGroup(bound:Record<string,unknown>,group:VerifiedGroup) {
  if(!group.stay)return attachReceiptGroup(bound,group.components);
  const {withVerifiedPos58StayActions}=await import('./pos58-stay-receipt.server');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  return attachReceiptGroup(await withVerifiedPos58StayActions(bound,group.stay,group.members,group.charges,supabaseAdmin),group.components);
}

function attachReceiptGroup(bound:Record<string,unknown>,components?:{payment_id:string;method:string;amount:number;created_at:string}[]) {
  if(!components)return bound;
  const snapshot=bound['receipt_snapshot'];
  if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))throw Error('Snapshot pembayaran tidak tersedia.');
  return {...bound,receipt_snapshot:{...snapshot,verified_payment_components:components}};
}

const terminalPattern = /^[A-Za-z0-9+/]{43}=$/;

// Owner's queue is populated exclusively by server-recorded spool events.
// The RPC is restricted to service_role; this adapter supplies the session
// identity only after verifying the authenticated Owner role.
const ownerAuditRow = z.object({
  print_request_id: z.string().uuid(),
  spool_event_id: z.string().uuid(),
  transaction_number: z.string().min(1),
  print_no: z.number().int().min(1),
  payment_method: z.string().min(1),
  payment_amount: z.number().nonnegative(),
  job_id: z.number().int().positive(),
  terminal_id: z.string().min(1),
  observed_at: z.string().min(1),
  status: z.literal('SPOOL_SUBMITTED'),
}).strict();

export const listPos58PendingOwnerConfirmation = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ limit: z.number().int().min(1).max(50) }).strict())
  .handler(async ({ data, context }) => {
    const { pos58AuditAllowed } = await import('./pos58-audit-http.server');
    if (!pos58AuditAllowed(getRequest())) throw new Error('Daftar audit POS58 belum diizinkan.');
    const { data: isOwner, error: roleError } = await context.supabase.rpc('has_role', {
      _user_id: context.userId, _role: 'owner',
    });
    if (roleError || isOwner !== true) throw new Error('Hanya Owner dapat memeriksa daftar audit.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const client = supabaseAdmin as unknown as {
      rpc(name: 'list_pos58_pending_owner_confirmation', args: {
        _owner_id: string; _limit: number;
      }): Promise<{ data: unknown; error: unknown }>;
    };
    const { data: rows, error } = await client.rpc('list_pos58_pending_owner_confirmation', {
      _owner_id: context.userId, _limit: data.limit,
    });
    if (error) throw new Error('Daftar audit belum tersedia di server STAGING.');
    return { items: z.array(ownerAuditRow).max(50).parse(rows ?? []) };
  });

export const confirmPos58Physical = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({
    printRequestId: z.string().uuid(), spoolEventId: z.string().uuid(), confirmationId: z.string().uuid(),
  }).strict())
  .handler(async ({ data, context }) => {
    const { pos58AuditAllowed } = await import('./pos58-audit-http.server');
    if (!pos58AuditAllowed(getRequest())) throw new Error('Konfirmasi POS58 belum diizinkan.');
    const { data: owner, error: roleError } = await context.supabase.rpc('has_role', {
      _user_id: context.userId, _role: 'owner',
    });
    if (roleError || owner !== true) throw new Error('Hanya Owner dapat mengonfirmasi hasil fisik.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const args = {
      _print_request_id: data.printRequestId, _spool_event_id: data.spoolEventId,
      _confirmation_id: data.confirmationId, _owner_id: context.userId,
    };
    const client = supabaseAdmin as unknown as {
      rpc(name: 'confirm_pos58_owner_evidence', input: typeof args): Promise<{ error: unknown }>;
    };
    const { error } = await client.rpc('confirm_pos58_owner_evidence', args);
    if (error) throw new Error('Hasil fisik belum dikonfirmasi. Periksa bukti spooler.');
    return { confirmed: true };
  });

export const downloadPos58OfficialPreview = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ paymentId: z.string().uuid(), requestKey: z.string().uuid(), groupPaymentIds:z.array(z.string().uuid()).min(1).max(6).optional(), layout: z.literal('compact_charge').optional() }).strict())
  .handler(async ({ data, context }) => {
    const origin = process.env['POS58_OFFICIAL_PREVIEW_ORIGIN'];
    const key = process.env['POS58_OFFICIAL_PREVIEW_PRIVATE_KEY_PEM'];
    const bindings = process.env['POS58_OFFICIAL_PREVIEW_BINDINGS'];
    if (process.env['POS58_OFFICIAL_PREVIEW_ENABLED'] !== 'true' ||
        process.env['POS58_OFFICIAL_RPC_REVIEWED'] !== 'true' ||
        !origin || new URL(getRequest().url).origin !== origin || !key || !bindings) {
      throw new Error('Jalur paket POS58 belum diizinkan.');
    }
    const paired = z.record(z.string().uuid(), z.string().length(44).regex(terminalPattern)).parse(JSON.parse(bindings));
    const terminal = Object.hasOwn(paired, context.userId) ? paired[context.userId] : undefined;
    if (!terminal) throw new Error('Terminal operator belum terdaftar.');

    // The generated client contract remains unchanged until the pending SQL is
    // reviewed and applied in staging. This adapter supplies no service role.
    const client = context.supabase as unknown as {
      rpc(name: 'prepare_receipt_gdi', args: {
        _payment_id: string; _idempotency_key: string; _terminal_id: string;
      }): Promise<{ data: unknown; error: unknown }>;
    };
    const group=await verifiedReceiptGroup(context.supabase,data.paymentId,data.groupPaymentIds);
    const result = await client.rpc('prepare_receipt_gdi', {
      _payment_id: data.paymentId,
      _idempotency_key: data.requestKey,
      _terminal_id: terminal,
    });
    if (result.error || !result.data || typeof result.data !== 'object') {
      throw new Error('Server belum dapat mengonfirmasi permintaan struk. Gunakan permintaan yang sama untuk cek ulang.');
    }
    const bound = result.data as Record<string, unknown>;
    if (bound['payment_id'] !== data.paymentId.toLowerCase() || bound['actor_id'] !== context.userId) {
      throw new Error('Binding pembayaran atau operator tidak cocok.');
    }
    const { signPos58OfficialPreview } = await import('./pos58-official-package.server');
    return { contents: signPos58OfficialPreview(seasonForTerminal(await attachVerifiedGroup(await completePos58Receipt(bound,context.supabase),group),terminal), terminal, key, Date.now(), data.layout) };
  });


/**
 * Physical submission authorization is distinct from the Preview Only path.
 * Fail closed unless the operator/terminal/origin/Owner gates are provisioned.
 * No key or terminal signing credential enters the browser bundle.
 */
export const downloadPos58OfficialPhysical = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ paymentId: z.string().uuid(), requestKey: z.string().uuid(), groupPaymentIds:z.array(z.string().uuid()).min(1).max(6).optional(), layout: z.literal('compact_charge').optional() }).strict())
  .handler(async ({ data, context }) => {
    const origin = process.env['POS58_OFFICIAL_PHYSICAL_ORIGIN'];
    const key = process.env['POS58_OFFICIAL_PHYSICAL_PRIVATE_KEY_PEM'];
    const bindings = process.env['POS58_OFFICIAL_PHYSICAL_BINDINGS'];
    if (process.env['POS58_OFFICIAL_PHYSICAL_ENABLED'] !== 'true' ||
        process.env['POS58_OFFICIAL_PHYSICAL_OWNER_APPROVED'] !== 'true' ||
        process.env['POS58_OFFICIAL_RPC_REVIEWED'] !== 'true' ||
        !origin || new URL(getRequest().url).origin !== origin || !key || !bindings) {
      throw new Error('Cetak fisik resmi POS58 belum diaktifkan oleh Owner.');
    }

    const paired = z.record(z.string().uuid(), z.string().length(44).regex(terminalPattern)).parse(JSON.parse(bindings));
    const terminal = Object.hasOwn(paired, context.userId) ? paired[context.userId] : undefined;
    if (!terminal) throw new Error('Terminal operator belum terdaftar untuk cetak resmi.');
    // Reject an invalid private key before reserving a receipt/print number.
    const { readPos58PrivateKey, signPos58OfficialPhysical } = await import('./pos58-official-package.server');
    const signingKey = readPos58PrivateKey(key);
    const client = context.supabase as unknown as {
      rpc(name: 'prepare_receipt_gdi', args: {
        _payment_id: string; _idempotency_key: string; _terminal_id: string;
      }): Promise<{ data: unknown; error: unknown }>;
    };
    const group=await verifiedReceiptGroup(context.supabase,data.paymentId,data.groupPaymentIds);
    const result = await client.rpc('prepare_receipt_gdi', {
      _payment_id: data.paymentId,
      _idempotency_key: data.requestKey,
      _terminal_id: terminal,
    });
    if (result.error || !result.data || typeof result.data !== 'object') {
      throw new Error('Permintaan cetak belum dapat diverifikasi. Jangan mengirim ulang otomatis.');
    }
    const bound = result.data as Record<string, unknown>;
    if (bound['payment_id'] !== data.paymentId.toLowerCase() || bound['actor_id'] !== context.userId) {
      throw new Error('Pembayaran atau identitas operator tidak sesuai.');
    }
    return { contents: signPos58OfficialPhysical(seasonForTerminal(await attachVerifiedGroup(await completePos58Receipt(bound,context.supabase),group),terminal), terminal, signingKey, Date.now(), data.layout) };
  });
