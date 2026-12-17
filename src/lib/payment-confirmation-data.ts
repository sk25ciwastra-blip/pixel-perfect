import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import { buildPaymentConfirmation, type ConfirmationRefund } from './payment-confirmation';

async function required<T>(request: PromiseLike<{ data: T; error: { message: string } | null }>, label: string): Promise<NonNullable<T>> {
  const result = await request;
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  if (result.data == null) throw new Error(`${label}: data tidak tersedia atau akses ditolak.`);
  return result.data as NonNullable<T>;
}
export async function confirmationPages<T>(read: (from: number, to: number) => PromiseLike<{
  data: T[] | null; error: { message: string } | null;
}>) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await required(read(offset, offset + 99), 'Histori pembayaran');
    rows.push(...page);
    if (page.length < 100) return rows;
  }
}
// The existing authorized ledger digest does not include the charge-event linkage.
 // Verify those separately, using only scoped RLS reads and no write or privilege change.
function chargeContext(events: { id: string; transaction_id: string; kind: string; amount: number; created_at: string }[],
    payments: { id: string; charge_event_id?: string | null }[]) {
  return JSON.stringify([
    events.map(e => [e.id, e.transaction_id, e.kind, e.amount, e.created_at]).sort((a,b) => String(a[0]).localeCompare(String(b[0]))),
    payments.filter(p => p.charge_event_id).map(p => [p.id,p.charge_event_id]).sort((a,b) => a[0]!.localeCompare(b[0]!)),
  ]);
}
async function readChargeEvents(client: SupabaseClient<Database>, transactionId: string) {
  return confirmationPages((from, to) => client.from('finance_charge_events')
    .select('id,transaction_id,kind,amount,created_at').eq('transaction_id',transactionId)
    .order('id',{ascending:true}).range(from,to));
}
async function readChargeContext(client: SupabaseClient<Database>, transactionId: string) {
  const [events, links] = await Promise.all([
    readChargeEvents(client,transactionId),
    confirmationPages((from,to) => client.from('payments').select('id,charge_event_id')
      .eq('transaction_id',transactionId).not('charge_event_id','is',null).order('id',{ascending:true}).range(from,to)),
  ]);
  return chargeContext(events,links);
}

async function frontdesk(client: SupabaseClient<Database>) {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error('Sesi login tidak tersedia.');
  const role = await required(client.from('user_roles').select('role').eq('user_id', data.user.id).single(), 'Izin');
  if (role.role === 'owner') return { owner: true, userId: data.user.id };
  const employee = await required(client.from('employees').select('active,position')
    .eq('user_id', data.user.id).single(), 'Izin karyawan');
  if (role.role !== 'employee' || !employee.active || !['supervisor', 'receptionist'].includes(employee.position)) {
    throw new Error('Akses Payment Confirmation ditolak.');
  }
  return { owner: false, userId: data.user.id };
}
function configText(config: Json, key: string) {
  if (!config || Array.isArray(config) || typeof config !== 'object') return '';
  const value = config[key];
  return typeof value === 'string' ? value : '';
}

async function completeRefunds(transactionId: string, actorId: string, client: SupabaseClient<Database>) {
  const payload = await required(client.rpc('read_payment_confirmation_refunds', { _transaction_id: transactionId }), 'Histori refund terotorisasi');
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || payload['schema_version'] !== 1 ||
    payload['transaction_id'] !== transactionId || payload['actor_id'] !== actorId || payload['complete'] !== true ||
    !Number.isSafeInteger(payload['refund_count']) || !Array.isArray(payload['refunds']) ||
    payload['refund_count'] !== payload['refunds'].length || typeof payload['ledger_revision'] !== 'string' ||
    !Number.isSafeInteger(payload['payment_count']) || typeof payload['payment_count'] !== 'number' || payload['payment_count'] < 0 ||
    typeof payload['payment_digest'] !== 'string' || !/^[a-f0-9]{64}$/.test(payload['payment_digest']) ||
    !/^[a-f0-9]{32}$/.test(payload['ledger_revision'])) {
    throw new Error('Histori refund tidak lengkap atau kontrak akses tidak cocok.');
  }
  const refunds: ConfirmationRefund[] = payload['refunds'].map(row => {
    if (!row || typeof row !== 'object' || Array.isArray(row) || row['transaction_id'] !== transactionId ||
      typeof row['id'] !== 'string' || typeof row['amount'] !== 'number' || typeof row['created_at'] !== 'string' ||
      typeof row['refund_method'] !== 'string') throw new Error('Histori refund tidak lengkap atau transaksi tidak cocok.');
    return { id: row['id'], transaction_id: transactionId, amount: row['amount'], created_at: row['created_at'], refund_method: row['refund_method'] };
  });
  // Optional additive server projection; legacy RPCs still use existing RLS-scoped reads.
  const rawCharge = payload['charge_context'];
  let authorizedCharge: { events: Awaited<ReturnType<typeof readChargeEvents>>; fingerprint: string } | undefined;
  if (rawCharge !== undefined) {
    if (!rawCharge || typeof rawCharge !== 'object' || Array.isArray(rawCharge) || rawCharge['complete'] !== true ||
        !Array.isArray(rawCharge['events']) || !Array.isArray(rawCharge['links'])) {
      throw new Error('Proyeksi biaya tambahan tidak lengkap.');
    }
    const events = rawCharge['events'].map(row => {
      if (!row || typeof row !== 'object' || Array.isArray(row) || typeof row['id'] !== 'string' ||
          row['transaction_id'] !== transactionId || typeof row['kind'] !== 'string' ||
          typeof row['amount'] !== 'number' || typeof row['created_at'] !== 'string') throw new Error('Proyeksi biaya tambahan tidak valid.');
      return { id:row['id'],transaction_id:transactionId,kind:row['kind'],amount:row['amount'],created_at:row['created_at'] };
    });
    const links = rawCharge['links'].map(row => {
      if (!row || typeof row !== 'object' || Array.isArray(row) || typeof row['id'] !== 'string' ||
        typeof row['charge_event_id'] !== 'string') throw new Error('Referensi pembayaran tambahan tidak valid.');
      return {id:row['id'],charge_event_id:row['charge_event_id']};
    });
    authorizedCharge = {events,fingerprint:chargeContext(events,links)};
  }
  const rawStaff=payload['payment_staff'];
  let paymentStaff: {id:string;name:string|null}[]|undefined;
  if(rawStaff!==undefined){
    if(!Array.isArray(rawStaff)||rawStaff.length!==payload['payment_count'])throw Error('Identitas petugas tidak lengkap.');
    paymentStaff=rawStaff.map(row=>{
      if(!row||typeof row!=='object'||Array.isArray(row)||typeof row['id']!=='string'||(row['name']!==null&&(typeof row['name']!=='string'||!row['name'].trim())))throw Error('Identitas petugas tidak valid.');
      return {id:row['id'],name:row['name'] as string|null};
    });
    if(new Set(paymentStaff.map(p=>p.id)).size!==paymentStaff.length)throw Error('Identitas petugas duplikat.');
  }
  return { paymentStaff, refunds, revision: payload['ledger_revision'], paymentCount: payload['payment_count'], paymentDigest: payload['payment_digest'], authorizedCharge };
}

/** Read-only browser/RLS queries. No receipt RPC, public URL, storage or financial writes. */
export async function loadPaymentConfirmation(transactionId: string, client: SupabaseClient<Database>) {
  const access = await frontdesk(client);
  if (!transactionId) throw new Error('Pilih transaksi terlebih dahulu.');
  // The trusted refund RPC verifies access independently; the read-only,
  // RLS-scoped transaction request can overlap it without changing any guard.
  const [initialRefunds, t] = await Promise.all([
    completeRefunds(transactionId, access.userId, client),
    required(client.from('transactions').select('*').eq('id', transactionId).single(), 'Transaksi'),
  ]);
  if (!t.package_id) throw new Error('Paket transaksi belum tersedia.');
  // These reads depend only on the transaction ID and may run concurrently.
  // Refund RPC authorization and ledger digest verification remain mandatory.
  const [guest, room, pkg, payments, templates, chargeEvents] = await Promise.all([
    required(client.from('guests').select('id,full_name,phone,address').eq('id', t.guest_id).single(), 'Tamu'),
    required(client.from('rooms').select('id,room_number,room_type_id').eq('id', t.room_id).single(), 'Kamar'),
    required(client.from('packages').select('id,name,time_mode').eq('id', t.package_id).single(), 'Paket'),
    confirmationPages((from, to) => client.from('payments')
      .select('id,transaction_id,amount,created_at,kind,method,charge_event_id').eq('transaction_id', transactionId)
      .order('created_at', { ascending: true }).order('id', { ascending: true }).range(from, to)),
    // ACTIVE is the official template contract; published_at may legitimately be NULL.
    confirmationPages((from, to) => client.from('receipt_template_versions').select('header_config')
      .eq('status', 'ACTIVE').eq('language', 'en').eq('paper_width_mm', 58)
      .in('template_kind', ['BOOKING', 'WALK_IN']).order('id', { ascending: true }).range(from, to)),
    initialRefunds.authorizedCharge?.events ?? readChargeEvents(client,transactionId),
  ]);
  const paymentCanonical = JSON.stringify(payments.map(p => [p.id, p.transaction_id,
    String(Math.round(p.amount * 100)), new Date(p.created_at).toISOString(), p.kind, p.method]));
  const [roomType, digestBytes] = await Promise.all([
    required(client.from('room_types').select('id,name').eq('id', room.room_type_id).single(), 'Tipe kamar'),
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(paymentCanonical)),
  ]);
  const paymentDigest = Array.from(new Uint8Array(digestBytes))
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
  if (payments.length !== initialRefunds.paymentCount || paymentDigest !== initialRefunds.paymentDigest) {
    throw new Error('Histori pembayaran tidak lengkap atau berubah; muat ulang Payment Confirmation.');
  }
  const refunds = initialRefunds.refunds;
  if(initialRefunds.paymentStaff&&initialRefunds.paymentStaff.some(s=>!payments.some(p=>p.id===s.id)))throw Error('Identitas petugas tidak cocok dengan pembayaran.');
  const staffNames=new Map(initialRefunds.paymentStaff?.map(s=>[s.id,s.name]));
  const identities = templates.map(template => ({
    name: configText(template.header_config, 'title').trim() || configText(template.header_config, 'name').trim(),
    address: configText(template.header_config, 'address').trim(), city: configText(template.header_config, 'city').trim(),
    whatsapp: configText(template.header_config, 'whatsapp').trim(),
  }));
  const business = identities[0];
  if (!business?.name || identities.some(identity => !identity.name || JSON.stringify(identity) !== JSON.stringify(business))) {
    throw new Error('Konfigurasi identitas resmi aktif tidak tersedia, tidak valid, atau tidak konsisten.');
  }
  // Recheck transaction/version and identity after paginated reads; reject a stale or revoked session.
  // Independently recheck the latest transaction, operator and full ledger
  // concurrently. The RPC validates the active actor and Training state, and
  // comparison below must match the original authorized operator.
  const sourceChargeContext = chargeContext(chargeEvents,payments);
  if (initialRefunds.authorizedCharge && initialRefunds.authorizedCharge.fingerprint !== sourceChargeContext) throw new Error('Referensi pembayaran tambahan tidak cocok.');
  const [latest, finalAccess, finalRefunds] = await Promise.all([
    required(client.from('transactions').select('updated_at').eq('id', transactionId).single(), 'Validasi transaksi'),
    frontdesk(client),
    completeRefunds(transactionId, access.userId, client),
  ]);
  const finalChargeContext = finalRefunds.authorizedCharge?.fingerprint ?? await readChargeContext(client,transactionId);
  if (sourceChargeContext !== finalChargeContext || access.userId !== finalAccess.userId || latest.updated_at !== t.updated_at ||
    JSON.stringify(initialRefunds.paymentStaff)!==JSON.stringify(finalRefunds.paymentStaff) || initialRefunds.revision !== finalRefunds.revision || initialRefunds.paymentDigest !== finalRefunds.paymentDigest ||
    initialRefunds.paymentCount !== finalRefunds.paymentCount || JSON.stringify(refunds) !== JSON.stringify(finalRefunds.refunds)) {
    throw new Error('Data atau akses berubah; muat ulang Payment Confirmation.');
  }
  return { ...buildPaymentConfirmation({ transaction: t, guest, room, roomType, package: pkg, payments:payments.map(p=>({...p,servedBy:staffNames.get(p.id)??null})), refunds, chargeEvents,
    refundsComplete: true, canReadGuestPhone: true, generatedAt: new Date().toISOString(), business }),
    // Bracketed independent reads, NOT an atomic financial snapshot. Also binds the login.
    ledgerRevision: access.userId + ':' + initialRefunds.revision,
    // Private validation metadata, never rendered in the PDF/JPG or sent to WhatsApp.
    sourceGuestId: guest.id,
    sourcePaymentDigest: initialRefunds.paymentDigest, sourceChargeContext };
}

/** Faster final guard after rendering. The trusted refund RPC's revision hashes
 * the entire transaction + payments + refunds. Recheck the actor/Training via
 * that RPC, confirm the guest contact and currently active template identity.
 * This replaces a second FULL data load, not the security checks. */
export async function revalidatePaymentConfirmation(
  document: { transactionId: string; ledgerRevision: string; sourceGuestId?: string;
    sourcePaymentDigest?: string; sourceChargeContext?: string; guest: { phone: string | null; name?: string; address?: string };
    business: { name: string; address: string; city: string; whatsapp: string } },
  client: SupabaseClient<Database>,
) {
  if (!document.transactionId || !document.sourceGuestId || !document.sourcePaymentDigest || typeof document.sourceChargeContext !== 'string' ||
      !/^[a-f0-9]{64}$/.test(document.sourcePaymentDigest)) {
    throw new Error('Validasi Bukti Digital tidak lengkap; unduh kembali.');
  }
  const [access, guest, templates] = await Promise.all([
    frontdesk(client),
    required(client.from('guests').select('id,phone,full_name,address').eq('id', document.sourceGuestId).single(), 'Validasi tamu'),
    confirmationPages((from, to) => client.from('receipt_template_versions').select('header_config')
      .eq('status', 'ACTIVE').eq('language', 'en').eq('paper_width_mm', 58)
      .in('template_kind', ['BOOKING', 'WALK_IN']).order('id', { ascending: true }).range(from, to)),
  ]);
  const identity = templates.map(template => ({
    name: configText(template.header_config, 'title').trim() || configText(template.header_config, 'name').trim(),
    address: configText(template.header_config, 'address').trim(),
    city: configText(template.header_config, 'city').trim(),
    whatsapp: configText(template.header_config, 'whatsapp').trim(),
  }));
  if (!identity.length || !identity[0]?.name ||
      identity.some(item => !item.name || JSON.stringify(item) !== JSON.stringify(identity[0]))) {
    throw new Error('Identitas resmi PDF berubah atau tidak tersedia; unduh kembali.');
  }
  // Existing PDF identity is also frozen during rendering, not just the ledger.
  if (JSON.stringify(identity[0]) !== JSON.stringify(document.business)) {
    throw new Error('Identitas resmi PDF berubah; unduh kembali.');
  }
  if (guest.id !== document.sourceGuestId || guest.phone !== document.guest.phone || (document.guest.name!==undefined && guest.full_name!==document.guest.name) || (document.guest.address!==undefined && (guest.address??'')!==document.guest.address)) {
    throw new Error('Data tamu berubah; unduh PDF kembali.');
  }
  const refundLedger = await completeRefunds(document.transactionId, access.userId, client);
  const latestChargeContext = refundLedger.authorizedCharge?.fingerprint ?? await readChargeContext(client,document.transactionId);
  if (document.ledgerRevision !== access.userId + ':' + refundLedger.revision ||
      document.sourcePaymentDigest !== refundLedger.paymentDigest || document.sourceChargeContext !== latestChargeContext) {
    throw new Error('Data atau sesi berubah; unduh PDF kembali.');
  }
}

/** Successful RPC identity is retained independently of optional PDF availability. Never retries check-in. */
export async function loadCheckInSuccess(transactionId: string, transactionNumber: string, client: SupabaseClient<Database>) {
  await frontdesk(client);
  const t = await required(client.from('transactions').select('id,transaction_number,status,started_at,ends_at,scheduled_check_out')
    .eq('id', transactionId).single(), 'Check-in berhasil; data terbaru belum tersedia');
  if (t.id !== transactionId || t.transaction_number !== transactionNumber || t.status !== 'check_in' || !t.started_at || !t.ends_at) {
    throw new Error('Check-in berhasil; hasil refresh transaksi belum cocok. Jangan ulang Check-in.');
  }
  return t;
}
