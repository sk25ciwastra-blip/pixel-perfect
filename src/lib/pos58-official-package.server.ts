import { createPrivateKey, sign } from 'node:crypto';
import { z } from 'zod';

const id = z.string().uuid().transform(value => value.toLowerCase());
const text = z.string().min(1).max(96).regex(/^[^\p{C}\p{Zl}\p{Zp}<>]+$/u).refine(value => value.trim().length > 0);
const money = z.number().int().min(0).max(999_999_999);
const time = z.string().datetime({ offset: true });
const payment = z.object({
  method: z.enum(['Cash', 'QRIS', 'Transfer']),
  amount: money,
  kind: text,
  charge_kind: z.enum(['extra_guest','room_transfer','extend','overtime']).nullish(),
  created_at: time,
});
function cleanPayment(raw: z.infer<typeof payment>) {
  const { charge_kind, ...rest } = raw;
  return charge_kind ? { ...rest, charge_kind } : rest;
}
const snapshot = z.object({
  registration_number: text,
  payment_reference: text,
  transaction_type: z.enum(['BOOKING', 'WALK_IN']),
  room: z.object({ number: text, type: text }),
  package: text,
  scheduled_check_in: time.nullish(),
  scheduled_check_out: time.nullish(),
  actual_check_in: time.nullish(),
  actual_check_out: time.nullish(),
  estimated_check_out: time.nullish(),
  current_payment: payment,
  payment_history: z.array(payment).max(20).default([]),
  total_bill: money,
  total_paid: money,
  // LIVE adapter explicitly identifies its legacy gross total; STAGING uses net.
  total_paid_basis: z.enum(['gross', 'net']).default('net'),
  gross_paid: money.optional(),
  outstanding_balance: money,
  extra_guest_charge: money.default(0),
  room_transfer_charge: money.default(0),
  extend_charge: money.default(0),
  overtime_charge: money.default(0),
  refund_total: money.default(0),
  payment_status: text,
});

const verifiedRequest = z.object({
  receipt_id: id,
  payment_id: id,
  actor_id: id,
  transaction_number: text,
  print_request_id: id,
  print_no: z.number().int().min(1).max(9999),
  receipt_snapshot: snapshot,
}).strict();

/**
 * Offline preparation only. A future authenticated server adapter must supply
 * the verified RPC bindings. Keep this off any browser-callable endpoint.
 */
function signPos58Official(input: unknown, terminalId: string, privateKeyPem: string, mode: 'preview' | 'physical', now: number, layout?: 'compact_charge') {
  const request = verifiedRequest.parse(input);
  if (terminalId.length !== 44 || !/^[A-Za-z0-9+/]{43}=$/.test(terminalId)) {
    throw new Error('ID terminal tidak valid.');
  }
  const key = createPrivateKey(privateKeyPem);
  const bits = key.asymmetricKeyDetails?.modulusLength ?? 0;
  if (key.asymmetricKeyType !== 'rsa' || bits < 2048 || bits > 4096 ||
      key.asymmetricKeyDetails?.publicExponent !== 65537n) {
    throw new Error('Kunci pratinjau struk resmi tidak valid.');
  }
  const receipt = request.receipt_snapshot;
  if (layout === 'compact_charge' && (!['extra_guest', 'extend', 'overtime'].includes(receipt.current_payment.charge_kind ?? '') || receipt.current_payment.amount <= 0)) {
    throw new Error('Snapshot bukan pembayaran biaya tambahan yang sah.');
  }
  const netPaid = receipt.total_paid_basis === 'gross'
    ? receipt.total_paid - receipt.refund_total : receipt.total_paid;
  const grossPaid = netPaid + receipt.refund_total;
  if (netPaid < 0 || !Number.isSafeInteger(grossPaid) || grossPaid > 999_999_999 ||
      (receipt.gross_paid !== undefined && receipt.gross_paid !== grossPaid) ||
      netPaid > receipt.total_bill || receipt.outstanding_balance !== receipt.total_bill - netPaid) {
    throw new Error('Total pembayaran dan refund snapshot tidak cocok.');
  }
  const booking = receipt.transaction_type === 'BOOKING';
  const checkIn = booking ? receipt.scheduled_check_in : receipt.actual_check_in;
  const checkOut = receipt.actual_check_out ?? (booking ? receipt.scheduled_check_out : receipt.estimated_check_out);
  if (!checkIn) throw new Error('Waktu check-in snapshot tidak tersedia.');
  const payload = {
    schema: mode === 'preview' ? 'pos58-official-preview-v1' : 'pos58-official-print-v1',
    ...(layout === 'compact_charge' ? { layout } : {}),
    terminal_id: terminalId,
    receipt_id: request.receipt_id,
    payment_id: request.payment_id,
    actor_id: request.actor_id,
    print_request_id: request.print_request_id,
    print_no: request.print_no,
    transaction_number: request.transaction_number,
    registration_number: receipt.registration_number,
    payment_reference: receipt.payment_reference,
    transaction_type: receipt.transaction_type,
    room: receipt.room.number,
    room_type: receipt.room.type,
    package_name: receipt.package,
    check_in: checkIn,
    check_out: checkOut ?? null,
    current_payment: cleanPayment(receipt.current_payment),
    payment_history: receipt.payment_history.map(cleanPayment),
    total_bill: receipt.total_bill,
    total_paid: netPaid,
    outstanding_balance: receipt.outstanding_balance,
    extra_guest_charge: receipt.extra_guest_charge,
    ...(receipt.room_transfer_charge > 0 ? { room_transfer_charge: receipt.room_transfer_charge } : {}),
    ...(receipt.extend_charge > 0 ? { extend_charge: receipt.extend_charge } : {}),
    ...(receipt.overtime_charge > 0 ? { overtime_charge: receipt.overtime_charge } : {}),
    ...(receipt.refund_total > 0 ? { refund_total: receipt.refund_total } : {}),
    payment_status: receipt.payment_status,
    expires_at_ms: now + 5 * 60 * 1000,
  };
  const bytes = Buffer.from(JSON.stringify(payload), 'utf8');
  if (bytes.length > 10_000) throw new Error('Snapshot terlalu besar untuk pratinjau POS58.');
  const marker = mode === 'preview' ? 'B25POS58O1' : 'B25POS58P1';
  return `${marker}.${bytes.toString('base64')}.${sign('RSA-SHA256', bytes, key).toString('base64')}`;
}

/** The preview signature is never a physical print authorization. */
export function signPos58OfficialPreview(input: unknown, terminalId: string, privateKeyPem: string, now = Date.now(), layout?: 'compact_charge') {
  return signPos58Official(input, terminalId, privateKeyPem, 'preview', now, layout);
}

/** Separate signed authorization: server feature gate + physical-only key required. */
export function signPos58OfficialPhysical(input: unknown, terminalId: string, privateKeyPem: string, now = Date.now(), layout?: 'compact_charge') {
  return signPos58Official(input, terminalId, privateKeyPem, 'physical', now, layout);
}
