import { confirmationDownloadFilename } from '../src/lib/payment-confirmation-filename';
import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PDFDocument, PDFArray, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { createClient } from '@supabase/supabase-js';
import { buildPaymentConfirmation, confirmationDate, confirmationStayDisplayTimes, confirmationReceiptPresentation, type ConfirmationInput } from '../src/lib/payment-confirmation';
import { loadPaymentConfirmation, loadCheckInSuccess, revalidatePaymentConfirmation } from '../src/lib/payment-confirmation-data';
import { generatePaymentConfirmationPdf, downloadConfirmationBytes } from '../src/lib/payment-confirmation-pdf';
import { createPaymentConfirmationActions, type ConfirmationDependencies, type ConfirmationState } from '../src/lib/payment-confirmation-actions';
import { canUseConfirmationPdf } from '../src/lib/payment-confirmation-access';
import { contextualTransactionDraft } from '../src/lib/whatsapp';

// Issue #45 example is fixture only; never reads or writes DEMO/Cloud data.
function fixture(): ConfirmationInput {
  return {
    transaction: { id: 'tx', transaction_number: 'BTRDTRX-000025', status: 'check_in', guest_id: 'guest', room_id: 'room',
      package_id: 'pkg', price_snapshot: 80000, base_price_snapshot: 80000, extra_guest_charge: 0,
      extra_guest_count: 0, extra_guest_unit_price: 50000, guest_count: 2,
      scheduled_check_in: '2026-11-12T06:58:00+07:00', scheduled_check_out: '2026-11-12T08:58:00+07:00',
      started_at: '2026-11-12T07:13:12+07:00', ends_at: '2026-11-12T08:58:00+07:00', checked_out_at: null,
      updated_at: '2026-11-12T07:13:12+07:00' },
    guest: { id: 'guest', full_name: 'Fixture Guest', phone: '081234567890' },
    room: { id: 'room', room_number: '03', room_type_id: 'type' }, roomType: { id: 'type', name: 'Fixture Type' },
    package: { id: 'pkg', name: 'Paket 2 Jam', time_mode: 'duration_midnight_cap' },
    payments: [
      { id: 'p2', transaction_id: 'tx', amount: 42000, created_at: '2026-11-12T07:12:00+07:00', kind: 'payment', method: 'QRIS' },
      { id: 'p1', transaction_id: 'tx', amount: 38000, created_at: '2026-11-12T06:00:00+07:00', kind: 'dp', method: 'QRIS' },
    ],
    refunds: [], refundsComplete: true, canReadGuestPhone: true,
    business: { name: 'Baturaden 25 Homestay', address: 'Fixture configured address', city: 'Fixture city', whatsapp: 'Fixture official contact' },
    generatedAt: '2026-11-12T07:14:00+07:00',
  };
}

test('DP + settlement snapshot, WIB, payment ordering and actual vs scheduled times', () => {
  const result = buildPaymentConfirmation(fixture());
  expect({ number: result.transactionNumber, code: result.package.code, totals: result.totals,
    payments: result.history.map(p => [p.id, p.kind, p.method, p.amount]), times: result.times }).toEqual({
    number: 'BTRDTRX-000025', code: 'P2', totals: { room: 80000, extraGuest: 0, bill: 80000, grossPaid: 80000,
      refunded: 0, netPaid: 80000, remaining: 0, credit: 0, status: 'PAID' },
    payments: [['p1', 'Deposit (DP)', 'QRIS', 38000], ['p2', 'Payment / Settlement', 'QRIS', 42000]],
    times: { scheduledCheckIn: '12 Nov 2026, 06:58 WIB', scheduledCheckOut: '12 Nov 2026, 08:58 WIB',
      actualCheckIn: '12 Nov 2026, 07:13 WIB', checkoutDeadline: '12 Nov 2026, 08:58 WIB', actualCheckOut: 'Not available' },
  });
  expect(confirmationDate('2026-11-11T23:58:00Z')).toBe('12 Nov 2026, 06:58 WIB');
});

test('partial, unpaid/empty, refunds, no proration, extra guest and invalid adjustments', () => {
  const input = fixture();
  input.payments = input.payments.slice(1);
  expect(buildPaymentConfirmation(input).totals).toMatchObject({ status: 'PARTIALLY PAID', remaining: 42000 });
  input.payments = [];
  expect(buildPaymentConfirmation(input).totals).toMatchObject({ status: 'UNPAID', remaining: 80000 });
  input.payments = fixture().payments;
  input.refunds = [{ id: 'r', transaction_id: 'tx', amount: 42000, created_at: '2026-11-12T08:00:00+07:00', refund_method: 'QRIS' }];
  expect(buildPaymentConfirmation(input).totals).toMatchObject({ status: 'PARTIALLY PAID', netPaid: 38000, refunded: 42000 });
  input.refunds[0]!.amount = 80000;
  expect(buildPaymentConfirmation(input).totals.status).toBe('UNPAID');
  input.refunds = [];
  Object.assign(input.transaction, { guest_count: 3, extra_guest_count: 1, extra_guest_charge: 50000, price_snapshot: 130000 });
  expect(buildPaymentConfirmation(input).totals).toMatchObject({ bill: 130000, room: 80000, extraGuest: 50000, remaining: 50000 });
  input.payments[0]!.kind = 'unknown-adjustment';
  expect(() => buildPaymentConfirmation(input)).toThrow('adjustment');
});

test('old late ends_at cannot leak as deadline; fixed modes and checked_out_at remain distinct', () => {
  const input = fixture(); input.transaction.ends_at = '2026-11-12T09:13:12+07:00';
  expect(buildPaymentConfirmation(input).times.checkoutDeadline).toContain('08:58');
  input.transaction.ends_at = '2026-11-12T08:50:00+07:00';
  expect(buildPaymentConfirmation(input).times.checkoutDeadline).toContain('08:50');
  input.transaction.ends_at = '2026-11-12T16:00:00+07:00'; input.package.time_mode = 'fixed_window';
  input.transaction.status = 'check_out'; input.transaction.checked_out_at = '2026-11-12T15:42:00+07:00';
  expect(buildPaymentConfirmation(input).times).toMatchObject({ checkoutDeadline: '12 Nov 2026, 16:00 WIB', actualCheckOut: '12 Nov 2026, 15:42 WIB' });
});

test('P24 booked stay preserves agreed checkout in receipt; actual arrival remains recorded', () => {
  const input = fixture();
  input.package.name = 'Paket 24 Jam';
  input.package.time_mode = 'duration';
  input.transaction.scheduled_check_in = '2026-12-03T07:00:00+07:00';
  input.transaction.scheduled_check_out = '2026-12-04T07:00:00+07:00';
  input.transaction.started_at = '2026-12-03T07:20:00+07:00';
  input.transaction.ends_at = '2026-12-04T07:00:00+07:00';
  const result = buildPaymentConfirmation(input);
  expect(result.times.scheduledCheckOut).toBe('04 Dec 2026, 07:00 WIB');
  expect(result.times.actualCheckIn).toBe('03 Dec 2026, 07:20 WIB');
  expect(result.times.checkoutDeadline).toBe('04 Dec 2026, 07:00 WIB');
  expect(result.times.actualCheckOut).toBe('Not available');
});

test('incomplete/denied/mismatched data fails closed, phone redaction, deterministic ties', () => {
  const input = fixture(); input.canReadGuestPhone = false;
  expect(buildPaymentConfirmation(input).guest.phone).toBeNull();
  input.payments[0]!.created_at = input.payments[1]!.created_at;
  expect(buildPaymentConfirmation(input).history.map(p => p.id)).toEqual(['p1', 'p2']);
  input.refundsComplete = false; expect(() => buildPaymentConfirmation(input)).toThrow('refund');
  input.refundsComplete = true; input.transaction.price_snapshot = null;
  expect(() => buildPaymentConfirmation(input)).toThrow('Total');
  input.transaction.price_snapshot = 80000; input.guest.id = 'wrong';
  expect(() => buildPaymentConfirmation(input)).toThrow('tidak cocok');
});

const logo = new Uint8Array(readFileSync('public/assets/email/b25-daily-weekly.png'));
async function pdfText(pdf: PDFDocument) {
  let result = '';
  for (const page of pdf.getPages()) {
    const contents = page.node.lookup(PDFName.of('Contents'), PDFArray);
    for (const ref of contents.asArray()) {
      const raw = pdf.context.lookup(ref, PDFRawStream);
      const stream = Buffer.from(decodePDFRawStream(raw).decode()).toString('latin1');
      result += [...stream.matchAll(/<([0-9A-F]+)>\s*Tj/gi)].map(m => Buffer.from(m[1]!, 'hex').toString('latin1')).join(' ');
    }
  }
  return result;
}
test('real landscape PDF, official logo, one page when it fits, full multipage history', async () => {
  const input=fixture();
  input.payments=input.payments.map(p=>({...p,servedBy:p.kind==='dp'?'Rina':'Siti'}));
  const data = buildPaymentConfirmation(input);
  const bytes = await generatePaymentConfirmationPdf(data, logo);
  expect(new TextDecoder().decode(bytes.slice(0, 8))).toStartWith('%PDF-');
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getPage(0).getWidth()).toBeGreaterThan(pdf.getPage(0).getHeight());
  expect(await pdfText(pdf)).toContain('BUKTI PELUNASAN BOOKING');
  expect(await pdfText(pdf)).toContain('hello@baturaden25.com');
  expect(await pdfText(pdf)).toContain('+62811669805');
  expect(await pdfText(pdf)).not.toContain('Fixture official contact');
  expect(await pdfText(pdf)).toContain('BTRDTRX-000025');
  expect(await pdfText(pdf)).toContain('Served by');
  expect(pdf.getPage(0).getWidth()).toBeCloseTo(210*72/25.4,2);
  expect(await pdfText(pdf)).toContain('Rina');
  expect(await pdfText(pdf)).toContain('Siti');
  expect(pdf.getPage(0).node.Resources()?.toString()).toContain('XObject');
  const summary = await PDFDocument.load(await generatePaymentConfirmationPdf(data, logo, undefined, true));
  expect(summary.getPage(0).getWidth()).toBeCloseTo(210*72/25.4,2);
  expect(summary.getPage(0).getHeight()).toBeCloseTo(148*72/25.4,2);
  expect(await pdfText(summary)).toContain('Informasi Menginap');
  expect(await pdfText(summary)).toContain('RINGKASAN TRANSAKSI');
  expect(confirmationDownloadFilename(data,'pdf',true)).toStartWith('RINGKASAN-');
  data.history = Array.from({ length: 205 }, (_, i) => ({ ...data.history[0]!, id: `p${i}`, method: `METHOD-${String(i).padStart(3, '0')}` }));
  const many = await PDFDocument.load(await generatePaymentConfirmationPdf(data, logo));
  expect(many.getPageCount()).toBeGreaterThan(1);
  const text = await pdfText(many);
  for (let i = 0; i < 205; i++) expect(text).toContain(`METHOD-${String(i).padStart(3, '0')}`);
  data.guest.name = 'A'.repeat(12000);
  const longNamePdf=await PDFDocument.load(await generatePaymentConfirmationPdf(data, logo));
  expect(longNamePdf.getPageCount()).toBeGreaterThan(1);
  expect((await pdfText(longNamePdf)).replace(/\s/g,'').match(/A{20,}/g)?.join('').length).toBe(12000);
  data.guest.name = '中文';
  await expect(generatePaymentConfirmationPdf(data, logo)).rejects.toThrow('font PDF');
});

test('Walk-in Paket Malam shows stored 02 Dec 08.00 WIB deadline in Detail/PDF/JPG source, no fictional actual checkout', async () => {
  const input = fixture();
  input.transaction.scheduled_check_in = null;
  input.transaction.scheduled_check_out = null;
  input.transaction.started_at = '2026-12-01T15:25:55Z'; // 1 Dec 22:25 WIB
  input.transaction.ends_at = '2026-12-02T01:00:00Z';   // 2 Dec 08:00 WIB
  input.transaction.checked_out_at = null;
  input.transaction.updated_at = input.transaction.started_at;
  input.package.name = 'Paket Malam';
  input.package.time_mode = 'fixed_window';
  const proof = buildPaymentConfirmation(input);
  expect(proof.origin).toBe('WALK_IN');
  expect(proof.times.scheduledCheckOut).toBe('Not available');
  expect(proof.times.actualCheckOut).toBe('Not available');
  expect(proof.times.checkoutDeadline).toBe('02 Dec 2026, 08:00 WIB');
  expect(confirmationStayDisplayTimes(proof.times)).toMatchObject({
    checkIn: '01 Dec 2026, 22:25 WIB',
    checkOut: '02 Dec 2026, 08:00 WIB',
    actualCheckOut: false,
  });
  const bytes = await generatePaymentConfirmationPdf(proof, logo);
  const pdfTextOutput = await pdfText(await PDFDocument.load(bytes));
  expect(pdfTextOutput).toContain('Check-out Due');
  expect(pdfTextOutput).toContain('02 Des 2026');
  expect(pdfTextOutput).toContain('08.00');
  expect(pdfTextOutput).not.toContain('Not available');
  // JPG uses this very PDF as input, so the same times appear in both.
  input.transaction.status = 'check_out';
  input.transaction.checked_out_at = '2026-12-02T00:40:00Z'; // actual 07:40
  const completed = buildPaymentConfirmation(input);
  expect(confirmationStayDisplayTimes(completed.times)).toMatchObject({
    checkOut: '02 Dec 2026, 07:40 WIB',
    actualCheckOut: true,
  });
  const completedText = await pdfText(await PDFDocument.load(await generatePaymentConfirmationPdf(completed, logo)));
  expect(completedText).toContain('Check-out Actual');
  expect(completedText).toContain('07.40');
});

function templateFixture(kind = 'BOOKING') {
  return { id: kind, template_kind: kind, status: 'ACTIVE', published_at: null as string | null,
    language: 'en', paper_width_mm: 58, header_config: { title: fixture().business.name,
      address: fixture().business.address, city: fixture().business.city, whatsapp: fixture().business.whatsapp } };
}
function transport(options: { role?: string; position?: string; loggedIn?: boolean; fail?: string; count?: number; stale?: boolean;
  templates?: ReturnType<typeof templateFixture>[]; active?: boolean; training?: boolean; ledgerChanged?: boolean;
  revokeOnFinal?: boolean; actorChanged?: boolean; refunds?: ConfirmationInput['refunds']; paymentOmitted?: boolean; paymentTampered?: boolean;
  refundPayload?: (payload: Record<string, unknown>, call: number) => unknown;
  charges?: NonNullable<ConfirmationInput['chargeEvents']>; extraPayments?: ConfirmationInput['payments'] } = {}) {
  const input = fixture(), requests: URL[] = [];
  const paymentRows = (options.count ? Array.from({ length: options.count }, (_, i) => ({ ...input.payments[0]!, id: `p${String(i).padStart(4, '0')}` }))
    : [...input.payments, ...(options.extraPayments ?? [])]).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id));
  const paymentDigest = createHash('sha256').update(JSON.stringify(paymentRows.map(p => [p.id, p.transaction_id,
    String(Math.round(p.amount * 100)), new Date(p.created_at).toISOString(), p.kind, p.method]))).digest('hex');
  let txReads = 0, rpcReads = 0, authReads = 0;
  const client = createClient('https://example.invalid', 'isolated-test-key', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: async (url, init) => {
    const u = new URL(String(url)); requests.push(u);
    const table = u.pathname.split('/').at(-1)!;
    if (table === 'read_payment_confirmation_refunds') {
      rpcReads++;
      expect(init?.method).toBe('POST');
      expect(JSON.parse(String(init?.body))).toEqual({ _transaction_id: 'tx' });
      if (options.training || (options.revokeOnFinal && rpcReads > 1) || options.fail === 'finance_refunds') {
        return new Response(JSON.stringify({ message: 'denied', code: '42501' }), { status: 403 });
      }
      const payload = { schema_version: 1, transaction_id: 'tx', actor_id: 'operator', complete: true,
        refund_count: options.refunds?.length ?? 0, refunds: options.refunds ?? [],
        payment_count: paymentRows.length, payment_digest: paymentDigest,
        ledger_revision: options.ledgerChanged && rpcReads > 1 ? 'b'.repeat(32) : 'a'.repeat(32) };
      return new Response(JSON.stringify(options.refundPayload ? options.refundPayload(payload, rpcReads) : payload),
        { headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'transactions') txReads++;
    if (options.fail === table) return new Response(JSON.stringify({ message: 'denied', code: '42501' }), { status: 403 });
    const objects: Record<string, unknown> = { user_roles: { role: options.role ?? 'owner' }, employees: { active: options.active ?? true, position: options.position ?? 'receptionist' },
      transactions: { ...input.transaction, updated_at: options.stale && txReads > 1 ? 'changed' : input.transaction.updated_at },
      guests: input.guest, rooms: input.room, packages: input.package, room_types: input.roomType };
    let body: unknown = objects[table];
    if (table === 'receipt_template_versions') {
      // Model Cloud rows and apply actual SDK query filters, rather than returning a canned header.
      let rows = options.templates ?? [templateFixture(), templateFixture('WALK_IN')];
      for (const key of ['status', 'language', 'paper_width_mm'] as const) {
        const filter = u.searchParams.get(key);
        if (filter) rows = rows.filter(row => `eq.${row[key]}` === filter);
      }
      const kinds = u.searchParams.get('template_kind');
      if (kinds) rows = rows.filter(row => kinds.slice(4, -1).split(',').includes(row.template_kind));
      if (u.searchParams.has('published_at')) rows = rows.filter(row => row.published_at !== null);
      rows = [...rows].sort((a, b) => a.id.localeCompare(b.id));
      const offset = Number(u.searchParams.get('offset') ?? 0), limit = Number(u.searchParams.get('limit') ?? 100);
      body = rows.slice(offset, offset + limit);
    }
    if (table === 'finance_charge_events') {
      const offset = Number(u.searchParams.get('offset') ?? 0), limit = Number(u.searchParams.get('limit') ?? 100);
      body = (options.charges ?? []).slice(offset,offset+limit);
    }
    if (table === 'payments' || table === 'finance_refunds') {
      const offset = Number(u.searchParams.get('offset') ?? 0), limit = Number(u.searchParams.get('limit') ?? 100);
      body = table === 'finance_refunds' ? [] : (options.paymentOmitted ? paymentRows.slice(1) : options.paymentTampered
        ? paymentRows.map((p, i) => i === 0 ? { ...p, amount: p.amount + 1 } : p) : paymentRows).slice(offset, offset + limit);
    }
    if (table === 'payments' && u.searchParams.get('select') === 'id,charge_event_id') {
      const offset = Number(u.searchParams.get('offset') ?? 0), limit = Number(u.searchParams.get('limit') ?? 100);
      body = paymentRows.filter(p=>p.charge_event_id).map(p=>({id:p.id,charge_event_id:p.charge_event_id})).slice(offset,offset+limit);
    }
    expect(init?.method ?? 'GET').toBe('GET');
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  } } });
  client.auth.getUser = async () => ({ data: { user: options.loggedIn === false ? null : { id: options.actorChanged && ++authReads > 1 ? 'other-operator' : 'operator' } }, error: null }) as never;
  return { client, requests };
}
test('RLS-scoped reads paginate history, select same TRX, never mutate; auth/permission/error/staleness gates', async () => {
  const { client, requests } = transport({ count: 205 });
  expect((await loadPaymentConfirmation('tx', client)).history).toHaveLength(205);
  expect(requests.filter(u => u.pathname.endsWith('/payments') && u.searchParams.get('select') !== 'id,charge_event_id')).toHaveLength(3);
  for (const u of requests.filter(u => /\/(payments|finance_refunds)$/.test(u.pathname))) expect(u.searchParams.get('transaction_id')).toBe('eq.tx');
  expect((await loadCheckInSuccess('tx', 'BTRDTRX-000025', client)).id).toBe('tx');
  await expect(loadCheckInSuccess('tx', 'wrong', client)).rejects.toThrow('Jangan ulang');
  await expect(loadPaymentConfirmation('tx', transport({ loggedIn: false }).client)).rejects.toThrow('login');
  expect((await loadPaymentConfirmation('tx', transport({ role: 'employee' }).client)).transactionId).toBe('tx');
  await expect(loadPaymentConfirmation('tx', transport({ role: 'employee', position: 'housekeeping' }).client)).rejects.toThrow('ditolak');
  await expect(loadPaymentConfirmation('tx', transport({ fail: 'finance_refunds' }).client)).rejects.toThrow('denied');
  await expect(loadPaymentConfirmation('tx', transport({ stale: true }).client)).rejects.toThrow('berubah');
});

test('staff PDF access: eligible roles, Training/inactive/other roles denied and refund RPC never writes', async () => {
  for (const [role, position] of [['owner', 'owner'], ['employee', 'supervisor'], ['employee', 'receptionist']]) {
    const { client, requests } = transport({ role, position, refunds: [{ id: 'other-operator-refund', transaction_id: 'tx',
      amount: 10000, created_at: '2026-11-12T09:00:00+07:00', refund_method: 'QRIS' }] });
    const doc = await loadPaymentConfirmation('tx', client);
    expect(doc.totals).toMatchObject({ refunded: 10000, netPaid: 70000, remaining: 10000, status: 'PARTIALLY PAID' });
    expect(doc.history.at(-1)?.type).toBe('refund');
    expect(requests.filter(u => u.pathname.endsWith('/read_payment_confirmation_refunds'))).toHaveLength(2);
    expect(requests.some(u => u.pathname.endsWith('/finance_refunds'))).toBe(false);
    expect(requests.some(u => /issue_|request_receipt|record_|storage/.test(u.pathname))).toBe(false);
    expect(canUseConfirmationPdf(true, true, position, 'NONE')).toBe(true);
    expect(canUseConfirmationPdf(true, true, position, 'PASSED')).toBe(true);
  }
  for (const position of ['housekeeping', 'inspector', 'investor', 'unknown']) {
    await expect(loadPaymentConfirmation('tx', transport({ role: 'employee', position }).client)).rejects.toThrow('ditolak');
    expect(canUseConfirmationPdf(true, true, position, 'NONE')).toBe(false);
  }
  for (const position of ['receptionist', 'supervisor']) {
    await expect(loadPaymentConfirmation('tx', transport({ role: 'employee', position, active: false }).client)).rejects.toThrow('ditolak');
    await expect(loadPaymentConfirmation('tx', transport({ role: 'employee', position, training: true }).client)).rejects.toThrow('denied');
    for (const status of ['ACTIVE', 'PENDING', 'FAILED', 'REVOKED', 'EXPIRED_PENDING_OWNER']) {
      expect(canUseConfirmationPdf(true, true, position, status)).toBe(false);
    }
  }
  await expect(loadPaymentConfirmation('tx', transport({ loggedIn: false }).client)).rejects.toThrow('login');
  expect(canUseConfirmationPdf(false, true, 'owner', 'NONE')).toBe(false);
  expect(canUseConfirmationPdf(true, false, 'owner', 'NONE')).toBe(false);
});

test('refund completeness/consistency fails closed, including missing RPC, changed ledger/access and cross-TRX payload', async () => {
  expect((await loadPaymentConfirmation('tx', transport().client)).totals.refunded).toBe(0);
  for (const refundPayload of [() => null, (p: Record<string, unknown>) => ({ ...p, complete: false }),
    (p: Record<string, unknown>) => ({ ...p, refund_count: 1 }), (p: Record<string, unknown>) => ({ ...p, transaction_id: 'other' }),
    (p: Record<string, unknown>) => ({ ...p, actor_id: 'other' }), (p: Record<string, unknown>) => ({ ...p, schema_version: 2 }),
    (p: Record<string, unknown>) => ({ ...p, ledger_revision: '' }), (p: Record<string, unknown>) => ({ ...p, refund_count: 1,
      refunds: [{ id: 'other', transaction_id: 'other', amount: 1, created_at: '2026-11-13T00:00:00Z', refund_method: 'CASH' }] })]) {
    await expect(loadPaymentConfirmation('tx', transport({ refundPayload }).client)).rejects.toThrow();
  }
  for (const options of [{ ledgerChanged: true }, { revokeOnFinal: true }, { actorChanged: true }, { fail: 'finance_refunds' },
    { paymentOmitted: true }, { paymentTampered: true },
    { refundPayload: () => ({ code: 'PGRST202', message: 'function unavailable' }) }]) {
    await expect(loadPaymentConfirmation('tx', transport(options).client)).rejects.toThrow();
  }
  const refunds = Array.from({ length: 205 }, (_, i) => ({ id: `refund-${i}`, transaction_id: 'tx', amount: 1,
    created_at: '2026-11-13T00:00:00Z', refund_method: 'CASH' }));
  expect((await loadPaymentConfirmation('tx', transport({ refunds }).client)).totals.refunded).toBe(205);
  const ui = readFileSync('src/components/konfirmasi-pembayaran.tsx', 'utf8');
  expect(ui).toContain('!hook.pdfAvailable'); expect(ui).not.toContain("peran !== 'owner'");
  expect(readFileSync('src/routes/booking.tsx', 'utf8')).toContain('<DialogCheckInBerhasil hook={paymentConfirmation}');
  expect(readFileSync('src/components/detail-transaksi.tsx', 'utf8')).toContain('<AksiPdfStruk hook={konfirmasi}');
});

test('official identity accepts ACTIVE unpublished Cloud templates and enforces shared valid headers', async () => {
  const { client, requests } = transport();
  expect((await loadPaymentConfirmation('tx', client)).business).toEqual(fixture().business);
  const query = requests.find(u => u.pathname.endsWith('/receipt_template_versions'))!.searchParams;
  expect(query.get('status')).toBe('eq.ACTIVE');
  expect(query.get('language')).toBe('eq.en');
  expect(query.get('paper_width_mm')).toBe('eq.58');
  expect(query.get('template_kind')).toBe('in.(BOOKING,WALK_IN)');
  expect(query.has('published_at')).toBe(false);
  expect(query.get('order')).toBe('id.asc');
  expect(query.get('select')).not.toContain('published_at');
  const inactive = { ...templateFixture(), status: 'RETIRED', published_at: '2026-11-01T00:00:00Z' };
  inactive.header_config = { ...inactive.header_config, title: 'Old identity' };
  expect((await loadPaymentConfirmation('tx', transport({ templates: [inactive, templateFixture('WALK_IN')] }).client)).business)
    .toEqual(fixture().business);
  for (const templates of [[], [inactive], [{ ...templateFixture(), header_config: { ...templateFixture().header_config, title: '  ' } }],
    [templateFixture(), { ...templateFixture('WALK_IN'), header_config: { ...templateFixture().header_config, whatsapp: 'different' } }]]) {
    await expect(loadPaymentConfirmation('tx', transport({ templates }).client)).rejects.toThrow('identitas resmi aktif');
  }
  const reversed = [templateFixture('WALK_IN'), templateFixture()];
  expect((await loadPaymentConfirmation('tx', transport({ templates: reversed }).client)).business).toEqual(fixture().business);
  // A conflicting active header on the next page must not be silently ignored.
  const many = Array.from({ length: 101 }, (_, i) => ({ ...templateFixture(), id: String(i).padStart(3, '0') }));
  many[100]!.header_config = { ...many[100]!.header_config, address: 'conflicting address' };
  await expect(loadPaymentConfirmation('tx', transport({ templates: many }).client)).rejects.toThrow('tidak konsisten');
  await expect(loadPaymentConfirmation('tx', transport({ fail: 'receipt_template_versions' }).client)).rejects.toThrow('denied');
});

test('success/close/PDF have no check-in or receipt side effects, gate OFF, manual WhatsApp, loading/cancel', async () => {
  const data = { ...buildPaymentConfirmation(fixture()), ledgerRevision: 'fixture-revision' };
  const states: ConfirmationState[] = [];
  let saves = 0, prints = 0, chats = 0, resolveLoad: ((data: typeof data) => void) | undefined;
  const deps: ConfirmationDependencies = { changed: state => states.push(state), thermalEnabled: () => false,
    refreshCheckIn: async (id, number) => ({ id, transaction_number: number, status: 'check_in', started_at: 'actual', ends_at: 'end', scheduled_check_out: 'schedule' }),
    load: async () => data, download: async () => () => { saves++; }, downloadJpg: async () => () => { saves++; }, print: async () => { prints++; },
    reserveWhatsApp: () => ({ close: () => {}, navigate: phone => { expect(phone).toBe('6281234567890'); chats++; } }) };
  const actions = createPaymentConfirmationActions(deps);
  await actions.captureCheckInSuccess({ transactionId: 'tx', transactionNumber: data.transactionNumber });
  expect(states.map(s => s.status)).toEqual(['loading', 'ready']);
  await expect(actions.openWhatsApp('tx')).rejects.toThrow('Unduh PDF dahulu');
  await expect(actions.print(data.transactionNumber)).rejects.toThrow('belum diaktifkan');
  await actions.download('tx'); await actions.openWhatsApp('tx');
  expect([saves, prints, chats]).toEqual([1, 0, 1]);
  data.guest.phone = 'invalid'; await actions.download('tx');
  await expect(actions.openWhatsApp('tx')).rejects.toThrow('belum valid');
  actions.clear(); expect(states.at(-1)?.status).toBe('closed');
  deps.load = () => new Promise(resolve => { resolveLoad = resolve; });
  const pending = actions.download('tx');
  await expect(actions.download('tx')).rejects.toThrow('sedang');
  actions.clear(); resolveLoad!(data);
  await expect(pending).rejects.toThrow('ditutup');
  deps.refreshCheckIn = async () => { throw new Error('refresh failed; do not retry check-in'); };
  await actions.captureCheckInSuccess({ transactionId: 'tx', transactionNumber: data.transactionNumber });
  expect(states.at(-1)).toMatchObject({ status: 'error', identity: { transactionId: 'tx' } });
});

test('fast final PDF check verifies server ledger, role and identity without a second full projection', async () => {
  const options: Parameters<typeof transport>[0] = {};
  const { client, requests } = transport(options);
  const data = await loadPaymentConfirmation('tx', client);
  const before = requests.length;
  await revalidatePaymentConfirmation(data, client);
  const followUp = requests.slice(before).map(request => request.pathname.split('/').at(-1));
  expect(followUp).toContain('read_payment_confirmation_refunds');
  expect(followUp).toContain('guests');
  expect(followUp).toContain('receipt_template_versions');
  for (const table of ['room_types', 'packages', 'rooms', 'transactions'])
    expect(followUp).not.toContain(table);
  expect(followUp.filter(name => name === 'read_payment_confirmation_refunds')).toHaveLength(1);
  expect(requests.slice(before).filter(u=>u.pathname.endsWith('/payments')).every(u=>u.searchParams.get('select')==='id,charge_event_id')).toBe(true);
  options.ledgerChanged = true;
  await expect(revalidatePaymentConfirmation(data, client)).rejects.toThrow('Data atau sesi berubah');
  options.ledgerChanged = false;
  options.revokeOnFinal = true;
  await expect(revalidatePaymentConfirmation(data, client)).rejects.toThrow();
  options.revokeOnFinal = false;
  options.templates = [];
  await expect(revalidatePaymentConfirmation(data, client)).rejects.toThrow('Identitas resmi');
  await expect(revalidatePaymentConfirmation({ ...data, sourcePaymentDigest: undefined }, client)).rejects.toThrow('tidak lengkap');
});

test('fast final verification runs before PDF/JPG saving and never bypasses a stale response', async () => {
  const data = { ...buildPaymentConfirmation(fixture()), ledgerRevision: 'operator:revision',
    sourceGuestId: 'guest', sourcePaymentDigest: 'a'.repeat(64) };
  let loads = 0, checks = 0, saves = 0, deny = false;
  const deps: ConfirmationDependencies = {
    changed: () => {}, thermalEnabled: () => false,
    refreshCheckIn: async (id, number) => ({ id, transaction_number: number, status: 'check_in',
      started_at: 'start', ends_at: 'end', scheduled_check_out: 'scheduled' }),
    load: async () => { loads++; return data; },
    revalidate: async (doc) => {
      checks++;
      expect(doc.sourcePaymentDigest).toBe(data.sourcePaymentDigest);
      if (deny) throw new Error('Data atau sesi berubah');
    },
    download: async () => () => { saves++; },
    downloadJpg: async () => () => { saves++; },
    print: async () => {}, reserveWhatsApp: () => ({ close: () => {}, navigate: () => {} }),
  };
  const actions = createPaymentConfirmationActions(deps);
  await actions.download('tx');
  await actions.downloadJpg('tx');
  expect([loads, checks, saves]).toEqual([2, 2, 2]);
  deny = true;
  await expect(actions.download('tx')).rejects.toThrow('Data atau sesi berubah');
  await expect(actions.downloadJpg('tx')).rejects.toThrow('Data atau sesi berubah');
  expect(saves).toBe(2);
});

test('download uses a local PDF Blob and filename, no print window or public upload', () => {
  const previousDocument = globalThis.document, previousCreate = URL.createObjectURL, previousRevoke = URL.revokeObjectURL;
  let clicked = false, removed = false, filename = '';
  URL.createObjectURL = (blob) => { expect(blob.type).toBe('application/pdf'); return 'blob:local'; };
  URL.revokeObjectURL = () => {};
  globalThis.document = { body: { appendChild: () => {} }, createElement: () => ({
    set href(value: string) { expect(value).toBe('blob:local'); }, set download(value: string) { filename = value; },
    click: () => { clicked = true; }, remove: () => { removed = true; },
  }) } as never;
  try { downloadConfirmationBytes(new Uint8Array([1, 2, 3]), buildPaymentConfirmation(fixture())); }
  finally { globalThis.document = previousDocument; URL.createObjectURL = previousCreate; URL.revokeObjectURL = previousRevoke; }
  expect([clicked, removed, filename]).toEqual([true, true, 'BO-PELUNASAN-FIXTURE-7890-BTRDTRX-000025.pdf']);
});

test('Booking integration adds headless success capture only, no new UI or second check-in path', () => {
  const source = readFileSync('src/routes/booking.tsx', 'utf8');
  expect(source.indexOf('if (checkInError)')).toBeLessThan(source.indexOf('void paymentConfirmation.captureCheckInSuccess'));
  expect(source.match(/captureCheckInSuccess\(/g)).toHaveLength(1);
  expect(source).toContain('transactionId: selectedBooking.id');
  expect(source).not.toContain('<PaymentConfirmation');
});

test('shortened Walk-in keeps full package price and actual 10.00 deadline in PDF/JPG source and manual WhatsApp draft', async () => {
  const input=fixture();
  Object.assign(input.transaction,{
    scheduled_check_in:null,scheduled_check_out:null,
    started_at:'2026-12-13T08:25:00+07:00',
    ends_at:'2026-12-13T10:00:00+07:00',
    checked_out_at:null,updated_at:'2026-12-13T08:25:00+07:00'
  });
  input.payments=[
    {id:'cash',transaction_id:'tx',amount:30000,created_at:input.transaction.started_at!,kind:'payment',method:'Cash'},
    {id:'qris',transaction_id:'tx',amount:50000,created_at:input.transaction.started_at!,kind:'payment',method:'QRIS'},
  ];
  input.generatedAt='2026-12-13T08:26:00+07:00';
  const proof=buildPaymentConfirmation(input);
  expect(proof.origin).toBe('WALK_IN');
  expect(proof.package.name).toBe('Paket 2 Jam');
  expect(proof.totals).toMatchObject({bill:80000,grossPaid:80000,remaining:0,status:'PAID'});
  expect(proof.times.checkoutDeadline).toBe('13 Dec 2026, 10:00 WIB');
  expect(confirmationStayDisplayTimes(proof.times)).toMatchObject({
    checkIn:'13 Dec 2026, 08:25 WIB',checkOut:'13 Dec 2026, 10:00 WIB',actualCheckOut:false
  });
  const pdf=await PDFDocument.load(await generatePaymentConfirmationPdf(proof,logo));
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getPage(0).getWidth()).toBeCloseTo(210*72/25.4,2);
  expect(pdf.getPage(0).getHeight()).toBeCloseTo(148*72/25.4,2);
  const rendered=await pdfText(pdf);
  expect(rendered).toContain('BUKTI PEMBAYARAN CHECK-IN');
  for(const value of ['CASH Rp30.000','QRIS Rp50.000','Rp80.000'])expect(rendered).toContain(value);
  const summary=await PDFDocument.load(await generatePaymentConfirmationPdf(proof,logo,undefined,true));
  expect(summary.getPageCount()).toBe(1);
  expect(summary.getPage(0).getWidth()).toBeCloseTo(210*72/25.4,2);
  const summaryText=await pdfText(summary);
  for(const value of ['RINGKASAN TRANSAKSI','CASH','QRIS','Rp30.000','Rp50.000','Rp80.000','Bukan bukti penerimaan uang baru'])expect(summaryText).toContain(value);
  expect(rendered).toContain('Check-out Due');
  expect(rendered).toContain('10.00');
  expect(rendered).not.toContain('10.25');
  const draft=contextualTransactionDraft(input.transaction,'Fixture Guest','05','Deluxe','Paket 2 Jam');
  expect(draft).toContain('Batas Check-out:');
  expect(draft).toContain('10.00');
  expect(draft).not.toContain('10.25');
  expect(draft).toContain('Paket 2 Jam');
});

test('separate check-in, booking full, deposit, settlement and adjusted summary with correct receipts', async () => {
  const booked=fixture(); booked.transaction.status='booking'; booked.transaction.started_at=null; booked.transaction.ends_at=null;
  const dp={...booked.payments[1]!,amount:40000};
  const settlement={...booked.payments[0]!,amount:40000};
  for (const [rows,kind,heading] of [
    [[{...dp,amount:80000}], 'BOOKING_FULL','BOOKING FULL PAYMENT'],
    [[dp], 'BOOKING_DP','BOOKING DEPOSIT (DP)'],
    [[dp,settlement], 'BOOKING_SETTLEMENT','BOOKING SETTLEMENT'],
  ] as const) {
    booked.payments=[...rows];
    const doc=buildPaymentConfirmation(booked);
    expect(confirmationReceiptPresentation(doc).kind).toBe(kind);
    const rendered=await pdfText(await PDFDocument.load(await generatePaymentConfirmationPdf(doc,logo)));
    expect(rendered).toContain(heading);
    expect(rendered).toContain('TRANSACTION ID');
    expect(rendered).toContain('Sisa Tagihan');
    expect(rendered).not.toContain('your booking');
  }
  const walk=fixture(); walk.transaction.scheduled_check_in=null;walk.transaction.scheduled_check_out=null;
  walk.payments=[{...walk.payments[0]!,amount:80000}];
  const doc=buildPaymentConfirmation(walk);
  expect(confirmationReceiptPresentation(doc).kind).toBe('CHECKIN');
  expect(await pdfText(await PDFDocument.load(await generatePaymentConfirmationPdf(doc,logo)))).toContain('CHECK-IN PAYMENT CONFIRMATION');
});

test('extra guest and transfer embedded, extend and overtime additive, exact charge-linked payment labels', async () => {
  const input=fixture();
  Object.assign(input.transaction,{price_snapshot:145000,base_price_snapshot:95000,extra_guest_charge:50000,extra_guest_count:1,guest_count:3,ends_at:'2026-11-12T10:58:00+07:00'});
  const amounts=[['extra_guest',50000],['room_transfer',15000],['extend',80000],['overtime',50000]] as const;
  input.chargeEvents=amounts.map(([kind,amount],i)=>({id:'charge'+i,transaction_id:'tx',kind,amount,created_at:input.generatedAt}));
  input.payments=[...input.payments,...amounts.map(([kind,amount],i)=>({id:'add'+i,transaction_id:'tx',kind:'payment',amount,created_at:input.generatedAt,method:'Cash',charge_event_id:'charge'+i}))];
  const doc=buildPaymentConfirmation(input);
  expect(doc.totals).toMatchObject({room:80000,extraGuest:50000,bill:275000,netPaid:275000,remaining:0});
  expect(doc.charges).toEqual({roomTransfer:15000,extend:80000,overtime:50000,extraGuest:50000});
  expect(doc.times.checkoutDeadline).toContain('10:58');
  expect(confirmationReceiptPresentation(doc).kind).toBe('SUMMARY');
  expect(doc.history.filter(h=>h.chargeKind).map(h=>h.kind).sort()).toEqual(['Extend','Extra Guest','Overtime','Room Transfer']);
  const rendered=await pdfText(await PDFDocument.load(await generatePaymentConfirmationPdf(doc,logo)));
  for(const label of ['TRANSACTION SUMMARY','Extra guest','Room transfer','Extend','Overtime'])expect(rendered).toContain(label);
  input.chargeEvents=input.chargeEvents.slice(1);
  expect(()=>buildPaymentConfirmation(input)).toThrow('biaya tambahan');
});

test('read-only charge context rejects hidden events or changed category before saving', async () => {
  const event={id:'ext',transaction_id:'tx',kind:'extend',amount:80000,created_at:'2026-11-12T07:14:00+07:00'};
  const p={id:'ext-pay',transaction_id:'tx',kind:'payment',method:'Cash',amount:80000,created_at:event.created_at,charge_event_id:event.id};
  const options:Parameters<typeof transport>[0]={charges:[event],extraPayments:[p]};
  const {client}=transport(options);
  const doc=await loadPaymentConfirmation('tx',client);
  expect(doc.totals.bill).toBe(160000);
  expect(doc.history.at(-1)?.chargeKind).toBe('extend');
  await revalidatePaymentConfirmation(doc,client);
  options.charges=[{...event,kind:'overtime'}];
  await expect(revalidatePaymentConfirmation(doc,client)).rejects.toThrow('Data atau sesi berubah');
  options.charges=[];
  await expect(loadPaymentConfirmation('tx',client)).rejects.toThrow('biaya tambahan');
});

test('authorized server charge projection works across receptionist shifts without widening table privileges', async () => {
  const charge={id:'other-shift',transaction_id:'tx',kind:'overtime',amount:50000,created_at:'2026-11-12T09:00:00+07:00'};
  const p={id:'other-shift-payment',transaction_id:'tx',kind:'payment',method:'Cash',amount:50000,created_at:charge.created_at,charge_event_id:charge.id};
  const {client,requests}=transport({role:'employee',position:'receptionist',extraPayments:[p],
    fail:'finance_charge_events',refundPayload:(payload)=>({...payload,charge_context:{complete:true,events:[charge],links:[{id:p.id,charge_event_id:charge.id}]}})});
  const doc=await loadPaymentConfirmation('tx',client);
  expect(doc.totals).toMatchObject({bill:130000,netPaid:130000,remaining:0});
  expect(doc.history.at(-1)?.chargeKind).toBe('overtime');
  await revalidatePaymentConfirmation(doc,client);
  expect(requests.some(u=>u.pathname.endsWith('/finance_charge_events'))).toBe(false);
});

test('operational payment proof exposes PDF and thermal only; no JPG production wiring', () => {
  for(const path of ['src/components/check-in-berhasil.tsx','src/components/konfirmasi-pembayaran.tsx']){
    const source=readFileSync(path,'utf8');
    expect(source).toContain('Unduh PDF');
    expect(source).not.toContain('Unduh JPG');
    expect(source).not.toContain('downloadJpg');
  }
  const hook=readFileSync('src/lib/use-payment-confirmation.ts','utf8');
  expect(hook).not.toContain("import('./payment-confirmation-jpg')");
  const booking=readFileSync('src/components/dashboard-booking-checkin.tsx','utf8');
  expect(booking).toContain('Bukti Pelunasan Booking');
  expect(booking).toContain('p.idempotency_key===attempt.components[item.method]');
  expect(booking).toContain('ReceiptPaymentsButton paymentIds={latestPaymentIds}');
  const guest=readFileSync('src/lib/extra-guest-mini-pdf.ts','utf8');
  const time=readFileSync('src/lib/stay-time-mini-pdf.ts','utf8');
  expect(guest).toContain("entry.chargeKind !== 'extra_guest'");
  expect(guest).toContain('Jumlah tamu sebelumnya');
  expect(time).toContain('entry.chargeKind !== input.kind');
  expect(time).toContain('Batas Check-out Sebelumnya');
  expect(time).toContain('Overtime tertagih');
});

test('individual historical PDF contains only selected payment, real logo, contact, and safe historical disclaimer', async () => {
  const {generateHistoricalPaymentPdf,selectHistoricalPayment}=await import('../src/lib/payment-history-proof');
  const doc=buildPaymentConfirmation(fixture());
  expect(selectHistoricalPayment(doc,'p1').title).toBe('PEMBAYARAN BOOKING (DP)');
  expect(selectHistoricalPayment(doc,'p2').title).toBe('PEMBAYARAN LANJUTAN BOOKING');
  const pdf=await PDFDocument.load(await generateHistoricalPaymentPdf(doc,'p2',{logoPng:logo}));
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getPage(0).getWidth()).toBeLessThan(pdf.getPage(0).getHeight());
  const rendered=await pdfText(pdf);
  for(const value of ['PEMBAYARAN LANJUTAN BOOKING','BTRDTRX-000025','42.000','QRIS','+62811669805','hello@baturaden25.com','Salinan riwayat pembayaran'])expect(rendered).toContain(value);
  expect(rendered).not.toContain('38.000');
  expect(rendered).not.toContain('80.000');
  expect(rendered).not.toContain('Fixture Type');
  expect(()=>selectHistoricalPayment(doc,'missing')).toThrow('tidak ditemukan');
});

test('individual payment download revalidates access before saving, rejects foreign ID and cancellation',async()=>{
  const doc={...buildPaymentConfirmation(fixture()),ledgerRevision:'fixture'};
  let saves=0,validations=0,denied=false;
  const actions=createPaymentConfirmationActions({
    changed:()=>{},thermalEnabled:()=>false,refreshCheckIn:async()=>{throw Error('unused')},
    load:async()=>doc,download:async()=>()=>{},
    downloadPayment:async(_data,id)=>{expect(id).toBe('p2');return()=>{saves++;}},
    revalidate:async()=>{validations++;if(denied)throw Error('access denied');},
    print:async()=>{},reserveWhatsApp:()=>({close:()=>{},navigate:()=>{}}),
  });
  await actions.downloadPayment('tx','p2');
  expect([saves,validations]).toEqual([1,1]);
  await expect(actions.downloadPayment('tx','foreign')).rejects.toThrow('tidak cocok');
  denied=true;
  await expect(actions.downloadPayment('tx','p2')).rejects.toThrow('access denied');
  expect(saves).toBe(1);
});

test('P12 delayed Booking displays stored agreed deadline; valid later Extend remains stored', () => {
  const input=fixture();
  input.package.name='Paket 12 Jam'; input.package.time_mode='duration';
  input.transaction.scheduled_check_in='2026-12-17T18:30:00+07:00';
  input.transaction.scheduled_check_out='2026-12-18T06:30:00+07:00';
  input.transaction.started_at='2026-12-17T20:09:54+07:00';
  input.transaction.ends_at='2026-12-18T06:30:00+07:00';
  expect(buildPaymentConfirmation(input).times.checkoutDeadline).toBe('18 Dec 2026, 06:30 WIB');
  input.transaction.ends_at='2026-12-18T08:30:00+07:00';
  expect(buildPaymentConfirmation(input).times.checkoutDeadline).toBe('18 Dec 2026, 08:30 WIB');
});

test('one historical proof shows both same-event methods and one total on A5',async()=>{
  const {generateHistoricalPaymentPdf,selectHistoricalPaymentGroup}=await import('../src/lib/payment-history-proof');
  const input=fixture();
  const at='2026-11-12T07:12:00+07:00';
  input.payments=[
    {id:'q',transaction_id:'tx',amount:50000,created_at:at,kind:'payment',method:'QRIS',servedBy:'Fixture Staff'},
    {id:'c',transaction_id:'tx',amount:30000,created_at:at,kind:'payment',method:'Cash',servedBy:'Fixture Staff'},
  ];
  const doc=buildPaymentConfirmation(input);
  expect(selectHistoricalPaymentGroup(doc,['q','c']).total).toBe(80000);
  const pdf=await PDFDocument.load(await generateHistoricalPaymentPdf(doc,['q','c'],{logoPng:logo}));
  expect(pdf.getPageCount()).toBe(1);
  const rendered=await pdfText(pdf);
  for(const value of ['QRIS','CASH','50.000','30.000','80.000'])expect(rendered).toContain(value);
  expect(()=>selectHistoricalPaymentGroup(buildPaymentConfirmation(fixture()),['p1','p2'])).toThrow('tidak cocok');
});
