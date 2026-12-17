import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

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
  .validator(z.object({ paymentId: z.string().uuid(), requestKey: z.string().uuid(), layout: z.literal('compact_charge').optional() }).strict())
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
    return { contents: signPos58OfficialPreview(bound, terminal, key, Date.now(), data.layout) };
  });


/**
 * Physical submission authorization is distinct from the Preview Only path.
 * Fail closed unless the operator/terminal/origin/Owner gates are provisioned.
 * No key or terminal signing credential enters the browser bundle.
 */
export const downloadPos58OfficialPhysical = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ paymentId: z.string().uuid(), requestKey: z.string().uuid(), layout: z.literal('compact_charge').optional() }).strict())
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
    return { contents: signPos58OfficialPhysical(bound, terminal, signingKey, Date.now(), data.layout) };
  });
