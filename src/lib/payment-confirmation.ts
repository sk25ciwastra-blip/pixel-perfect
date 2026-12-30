import { recordedSeasonCode, seasonLabel } from './year-end-pricing';
import type { Database } from '@/integrations/supabase/types';
import { batasCheckoutTransaksi } from './transaction-checkout-deadline';
import { hitungRincianTransaksi, type DetailCharge, type DetailChargeKind } from './detail-transaksi-finance';

type Tables = Database['public']['Tables'];
export type ConfirmationTransaction = Pick<Tables['transactions']['Row'],
  'id' | 'transaction_number' | 'status' | 'guest_id' | 'room_id' | 'package_id' |
  'price_snapshot' | 'base_price_snapshot' | 'extra_guest_charge' | 'extra_guest_count' |
  'extra_guest_unit_price' | 'guest_count' | 'scheduled_check_in' | 'scheduled_check_out' |
  'started_at' | 'ends_at' | 'checked_out_at' | 'updated_at'> & { day_mode?: string | null; created_at?: string | null };
export type ConfirmationPayment = Pick<Tables['payments']['Row'],
  'id' | 'transaction_id' | 'amount' | 'created_at' | 'kind' | 'method'> & { charge_event_id?: string | null; servedBy?: string | null };
export type ConfirmationRefund = Pick<Tables['finance_refunds']['Row'],
  'id' | 'transaction_id' | 'amount' | 'created_at' | 'refund_method'>;
export type ConfirmationInput = {
  transaction: ConfirmationTransaction;
  guest: Pick<Tables['guests']['Row'], 'id' | 'full_name' | 'phone'> & {address?: string};
  room: Pick<Tables['rooms']['Row'], 'id' | 'room_number' | 'room_type_id'>;
  roomType: Pick<Tables['room_types']['Row'], 'id' | 'name'>;
  package: Pick<Tables['packages']['Row'], 'id' | 'name' | 'time_mode'>;
  payments: ConfirmationPayment[];
  chargeEvents?: (DetailCharge & { transaction_id: string })[];
  refunds: ConfirmationRefund[];
  refundsComplete: boolean;
  canReadGuestPhone: boolean;
  business: { name: string; address: string; city: string; whatsapp: string };
  generatedAt: string;
};

export function confirmationMoney(value: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR',
    minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);
}
export function confirmationDate(value: string | null) {
  if (!value) return 'Not available';
  if (!Number.isFinite(Date.parse(value))) throw new Error('Tanggal dokumen tidak valid.');
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', day: '2-digit',
    month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(value)) + ' WIB';
}
function amount(value: number | null, label: string) {
  if (value === null || !Number.isFinite(value) || value < 0 ||
    Math.abs(value * 100 - Math.round(value * 100)) > 0.00001 || !Number.isSafeInteger(Math.round(value * 100))) {
    throw new Error(`${label} belum valid.`);
  }
  return Math.round(value * 100);
}
const packageCodes: Record<string, string> = {
  'Paket 2 Jam': 'P2', 'Paket 4 Jam': 'P4', 'Paket 6 Jam': 'P6', 'Paket 12 Jam': 'P12',
  'Paket 24 Jam': 'P24', 'Paket Pagi': 'PP', 'Paket Malam': 'PM', 'Paket Harian': 'PH', 'Paket Mingguan': 'PW',
};
export function buildPaymentConfirmation(input: ConfirmationInput) {
  const t = input.transaction;
  if (!input.refundsComplete) throw new Error('Histori refund lengkap belum dapat diverifikasi untuk akses ini.');
  if (!t.id || !t.transaction_number || input.guest.id !== t.guest_id || input.room.id !== t.room_id ||
    input.package.id !== t.package_id || input.roomType.id !== input.room.room_type_id) {
    throw new Error('Data transaksi belum lengkap atau tidak cocok.');
  }
  if (!input.guest.full_name || !input.business.name) throw new Error('Identitas dokumen belum tersedia.');
  for (const value of [input.generatedAt, t.scheduled_check_in, t.scheduled_check_out, t.started_at, t.ends_at, t.checked_out_at]) {
    confirmationDate(value);
  }
  if (t.status === 'check_out' && !t.checked_out_at) throw new Error('Waktu checkout aktual belum tersedia.');
  if (['check_in', 'check_out'].includes(t.status) && (!t.started_at || !t.ends_at)) {
    throw new Error('Waktu menginap aktual belum tersedia.');
  }
  const snapshot = amount(t.price_snapshot, 'Total tagihan');
  const extra = amount(t.extra_guest_charge, 'Biaya extra guest');
  const events = input.chargeEvents ?? [];
  if (events.some(event => event.transaction_id !== t.id)) throw new Error('Biaya tambahan tidak cocok dengan transaksi.');
  const byCharge = new Map(events.map(event => [event.id, event]));
  const hasChargeEvents = events.length > 0 || input.payments.some(payment => payment.charge_event_id);
  const charges = { roomTransfer: 0, extend: 0, overtime: 0, extraGuest: 0 };
  let total = snapshot;
  let base = t.base_price_snapshot === null ? snapshot - extra : amount(t.base_price_snapshot, 'Harga kamar');
  if (hasChargeEvents) {
    const breakdown = hitungRincianTransaksi({ priceSnapshot: t.price_snapshot, extraGuestCharge: t.extra_guest_charge,
      chargeEvents: events, payments: input.payments });
    if (!breakdown.valid || breakdown.base === null || breakdown.billed === null) {
      throw new Error('Rincian biaya tambahan belum terverifikasi: ' + breakdown.issues.join(' '));
    }
    base = amount(breakdown.base, 'Harga kamar');
    total = amount(breakdown.billed, 'Total tagihan');
    Object.assign(charges, {roomTransfer: breakdown.amounts.room_transfer, extend: breakdown.amounts.extend,
      overtime: breakdown.amounts.overtime, extraGuest: breakdown.amounts.extra_guest});
  } else if (base < 0 || base + extra !== snapshot) {
    throw new Error('Rincian harga tidak cocok dengan total tersimpan.');
  }
  const chargeLabels: Record<DetailChargeKind, string> = {extra_guest:'Extra Guest', room_transfer:'Room Transfer', extend:'Extend', overtime:'Overtime'};
  for (const count of [t.guest_count, t.extra_guest_count]) {
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('Jumlah tamu belum valid.');
  }
  const unit = amount(t.extra_guest_unit_price, 'Tarif extra guest');
  if (unit * t.extra_guest_count !== extra) throw new Error('Rincian extra guest tidak konsisten.');
  const seen = new Set<string>();
  const entries = [
    ...input.payments.map(p => ({ ...p, type: 'payment' as const, method: p.method, label:
      p.charge_event_id ? (chargeLabels[byCharge.get(p.charge_event_id)?.kind as DetailChargeKind] ?? '') :
      p.kind === 'dp' ? 'Deposit (DP)' : p.kind === 'payment' ? 'Payment / Settlement' : '',
      chargeKind: p.charge_event_id ? byCharge.get(p.charge_event_id)?.kind as DetailChargeKind | undefined : undefined })), 
    ...input.refunds.map(r => ({ ...r, type: 'refund' as const, method: r.refund_method, label: 'Refund' })),
  ].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id) || a.type.localeCompare(b.type));
  let paid = 0;
  let refunded = 0;
  const history = entries.map(entry => {
    const key = `${entry.type}:${entry.id}`;
    if (!entry.id || seen.has(key) || entry.transaction_id !== t.id || !entry.label || !entry.method) {
      throw new Error('Histori pembayaran tidak lengkap, duplikat, atau jenis adjustment belum didukung.');
    }
    seen.add(key);
    const value = amount(entry.amount, 'Nominal pembayaran/refund');
    if (entry.type === 'refund') refunded += value; else paid += value;
    return { id: entry.id, type: entry.type, date: confirmationDate(entry.created_at),
      kind: entry.label, method: entry.method, amount: value / 100,
      servedBy: entry.type==='payment' && 'servedBy' in entry ? entry.servedBy ?? null : null,
      ...('chargeKind' in entry && entry.chargeKind ? {chargeKind: entry.chargeKind, chargeEventId: entry.charge_event_id, chargeEventAt: byCharge.get(entry.charge_event_id??'')?.created_at??null} : {}) };
  });
  if (!Number.isSafeInteger(paid) || !Number.isSafeInteger(refunded) || refunded > paid) {
    throw new Error('Total pembayaran/refund tidak konsisten.');
  }
  const net = paid - refunded;
  // The same stored checkout boundary shown in Detail Transaksi and the PDF.
  // Walk-in uses ends_at; Booking keeps the stricter duration boundary.
  const deadline = charges.extend > 0 && t.ends_at ? t.ends_at : batasCheckoutTransaksi(t, input.package.time_mode);
  if (deadline && t.started_at && Date.parse(deadline) <= Date.parse(t.started_at)) {
    throw new Error('Batas checkout tidak valid; periksa transaksi.');
  }
  return {
    transactionId: t.id, transactionNumber: t.transaction_number, transactionStatus: t.status,
    origin: t.scheduled_check_in ? 'BOOKING' as const : 'WALK_IN' as const,
    generatedAt: confirmationDate(input.generatedAt), business: { ...input.business },
    guest: { name: input.guest.full_name, phone: input.canReadGuestPhone ? input.guest.phone : null, address: input.canReadGuestPhone ? input.guest.address ?? '' : '' },
    season: seasonLabel(recordedSeasonCode({mode:t.day_mode?.toLowerCase(),start:t.scheduled_check_in??t.started_at,recordedAt:t.created_at,packageName:input.package.name,roomType:input.roomType.name,basePrice:base/100})),
    room: { number: input.room.room_number, type: input.roomType.name },
    package: { code: packageCodes[input.package.name] ?? '', name: input.package.name },
    guests: { total: t.guest_count, extra: t.extra_guest_count, unitPrice: unit / 100 },
    times: { scheduledCheckIn: confirmationDate(t.scheduled_check_in), scheduledCheckOut: confirmationDate(t.scheduled_check_out),
      actualCheckIn: confirmationDate(t.started_at), checkoutDeadline: confirmationDate(deadline),
      actualCheckOut: confirmationDate(t.checked_out_at) },
    totals: { room: base / 100, extraGuest: extra / 100, bill: total / 100, grossPaid: paid / 100,
      refunded: refunded / 100, netPaid: net / 100, remaining: Math.max(total - net, 0) / 100,
      credit: Math.max(net - total, 0) / 100, status: net >= total ? 'PAID' : net > 0 ? 'PARTIALLY PAID' : 'UNPAID' },
    history,
    charges,
  };
}
export type PaymentConfirmation = ReturnType<typeof buildPaymentConfirmation> & { guestRequest?: string | null };

/** Resolve labels for both PDF and PDF-derived JPG.
 *  "Not available" is the actual null sentinel of confirmationDate().
 *  It must never outrank the official stored checkout deadline.
 */
export function confirmationStayDisplayTimes(times: {
  actualCheckIn: string;
  scheduledCheckIn: string;
  actualCheckOut: string;
  checkoutDeadline: string;
  scheduledCheckOut: string;
}) {
  const tersedia = (value: string) => !!value && value !== 'Not available' && value !== '—' && value !== '-';
  return {
    checkIn: tersedia(times.actualCheckIn) ? times.actualCheckIn : times.scheduledCheckIn,
    checkOut: tersedia(times.actualCheckOut) ? times.actualCheckOut
      : tersedia(times.checkoutDeadline) ? times.checkoutDeadline : times.scheduledCheckOut,
    actualCheckOut: tersedia(times.actualCheckOut),
  };
}

/** Display classification for a CURRENT transaction summary, not a reconstructed historical receipt. */
export function confirmationReceiptPresentation(data: PaymentConfirmation) {
  const payments = data.history.filter(item => item.type === 'payment' && !item.chargeKind);
  const dp = payments.filter(item => item.kind === 'Deposit (DP)').reduce((sum, item) => sum + item.amount, 0);
  const other = payments.filter(item => item.kind === 'Payment / Settlement').reduce((sum, item) => sum + item.amount, 0);
  const adjusted = data.history.some(item => item.type === 'refund' || item.chargeKind) || Object.values(data.charges ?? {}).some(v => v > 0);
  if (data.transactionStatus === 'cancelled' || adjusted || !payments.length || data.totals.credit > 0) return {
    kind:'SUMMARY', title:'TRANSACTION SUMMARY', note:'Current transaction and recorded payment history.', dp, other
  } as const;
  if (data.origin === 'WALK_IN') return {
    kind:'CHECKIN', title:'CHECK-IN PAYMENT CONFIRMATION', note:'Walk-in payment and recorded stay details.', dp, other
  } as const;
  if (data.totals.status === 'PAID') return dp > 0 && other > 0 ? {
    kind:'BOOKING_SETTLEMENT', title:'BOOKING SETTLEMENT', note:'Deposit and subsequent payments recorded. Balance is paid.', dp, other
  } as const : {
    kind:'BOOKING_FULL', title:'BOOKING FULL PAYMENT', note:'Booking payment recorded in full.', dp, other
  } as const;
  return {
    kind:other > 0 ? 'BOOKING_PARTIAL' : 'BOOKING_DP',
    title:other > 0 ? 'BOOKING PARTIAL PAYMENT' : 'BOOKING DEPOSIT (DP)',
    note:'Booking payment recorded. Remaining balance is due before check-in.', dp, other
  } as const;
}
