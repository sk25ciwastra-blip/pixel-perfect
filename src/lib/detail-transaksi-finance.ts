/** Source of truth for a transaction's on-screen billing breakdown.
 *
 * transactions.price_snapshot ALREADY includes room-transfer and extra-guest
 * charges. Only Extend / Overtime finance_charge_events are additive.
 * This mirrors the atomic checkout and receipt settlement contracts.
 *
 * Never treat a payment as a charge: a payment records cash movement while
 * the charge event records the liability. Hidden/unmatched charge events
 * must fail closed rather than showing a deceptively settled invoice.
 */
export type DetailCharge = {
  id: string;
  kind: string;
  amount: number | string;
  created_at?: string | null;
  processed_by?: string | null;
};
export type DetailPayment = {
  id: string;
  amount: number | string;
  charge_event_id?: string | null;
};

export type DetailChargeKind = 'extend' | 'overtime' | 'room_transfer' | 'extra_guest';

export const detailChargeLabel: Record<DetailChargeKind, string> = {
  extend: 'EXTEND',
  overtime: 'OVERTIME',
  room_transfer: 'PINDAH KAMAR',
  extra_guest: 'TAMU TAMBAHAN',
};

const validAmount = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
};

export function hitungRincianTransaksi({
  priceSnapshot,
  extraGuestCharge,
  chargeEvents,
  payments,
}: {
  priceSnapshot: number | string | null;
  extraGuestCharge: number | string | null;
  chargeEvents: DetailCharge[];
  payments: DetailPayment[];
}) {
  const issues: string[] = [];
  const snapshot = validAmount(priceSnapshot);
  const extraGuests = validAmount(extraGuestCharge);
  if (snapshot === null || extraGuests === null) {
    issues.push('Harga transaksi atau biaya tamu tambahan belum valid.');
  }

  const knownKinds = new Set<string>(Object.keys(detailChargeLabel));
  const byId = new Map<string, DetailCharge>();
  const sums: Record<DetailChargeKind, number> = {
    extend: 0, overtime: 0, room_transfer: 0, extra_guest: 0,
  };
  for (const charge of chargeEvents) {
    const value = validAmount(charge.amount);
    if (!charge.id || byId.has(charge.id) || !knownKinds.has(charge.kind) || value === null) {
      issues.push('Terdapat biaya tambahan yang belum dapat diverifikasi.');
      continue;
    }
    byId.set(charge.id, charge);
    sums[charge.kind as DetailChargeKind] += value;
  }

  // A linked payment is evidence of an event even if that event is hidden by
  // RLS for this operator; do not show a false Rp0 overtime in that situation.
  const paymentByCharge = new Map<string, number>();
  const seenPayments = new Set<string>();
  let paid = 0;
  for (const payment of payments) {
    const value = validAmount(payment.amount);
    if (!payment.id || seenPayments.has(payment.id) || value === null) {
      issues.push('Riwayat pembayaran tidak lengkap atau memiliki duplikasi.');
      continue;
    }
    seenPayments.add(payment.id);
    paid += value;
    if (payment.charge_event_id) {
      const chargeId = payment.charge_event_id;
      if (!byId.has(chargeId)) {
        issues.push('Ada pembayaran biaya tambahan yang belum dapat diakses. Periksa akses atau minta Owner memeriksa.');
      }
      paymentByCharge.set(chargeId, (paymentByCharge.get(chargeId) ?? 0) + value);
    }
  }

  for (const charge of byId.values()) {
    if ((paymentByCharge.get(charge.id) ?? 0) !== Number(charge.amount)) {
      issues.push('Pembayaran biaya tambahan belum cocok dengan charge resmi.');
    }
  }
  if (paid > Number.MAX_SAFE_INTEGER) issues.push('Total pembayaran melebihi batas angka yang aman.');

  // No double count: both price snapshot adjustments are embedded already.
  const base = snapshot === null || extraGuests === null
    ? null : snapshot - extraGuests - sums.room_transfer;
  if (base !== null && base < 0) {
    issues.push('Harga tersimpan lebih kecil daripada penyesuaian yang sudah masuk harga.');
  }
  if (sums.extra_guest > extraGuests!) {
    issues.push('Riwayat tambahan tamu lebih besar daripada biaya tamu yang tersimpan.');
  }

  const billed = snapshot === null ? null : snapshot + sums.extend + sums.overtime;
  if (billed !== null && !Number.isSafeInteger(billed)) issues.push('Total tagihan melebihi batas angka yang aman.');

  return {
    valid: issues.length === 0,
    issues: [...new Set(issues)],
    base: base !== null && base >= 0 ? base : null,
    snapshot,
    extraGuests,
    amounts: sums,
    billed,
    paid,
    outstanding: billed === null ? null : Math.max(billed - paid, 0),
    overpaid: billed === null ? null : Math.max(paid - billed, 0),
  };
}

/** Historical actual overrun, NOT the chargeable hours (which have a grace period).
 * Do not display an inferred number of billable hours as official ledger data.
 */
export function durasiLewatBatas(deadline: string | null, actualCheckout: string | null) {
  if (!deadline || !actualCheckout) return null;
  const start = Date.parse(deadline);
  const finish = Date.parse(actualCheckout);
  if (!Number.isFinite(start) || !Number.isFinite(finish)) return null;
  const minutes = Math.max(0, Math.floor((finish - start) / 60_000));
  return `${Math.floor(minutes / 60)} jam ${minutes % 60} menit`;
}
