/**
 * Dashboard presentation only. A two-method settlement creates two payment
 * rows with the exact same PostgreSQL transaction timestamp. Group only rows
 * from the same transaction, timestamp, kind and charge event; never merge a
 * later balance, a second Extend, or an unrelated cash payment.
 */
export type DashboardPayment = {
  id: string;
  transaction_id: string;
  amount: number;
  method: string;
  kind: string;
  created_at: string;
  charge_event_id: string | null;
};

export type DashboardPaymentGroup = {
  id: string;
  transactionId: string;
  nominal: number;
  metode: string[];
  kind: string;
  waktu: string;
  chargeEventId: string | null;
};

export function groupDashboardPayments(rows: readonly DashboardPayment[]): DashboardPaymentGroup[] {
  const groups = new Map<string, DashboardPaymentGroup>();
  for (const row of rows) {
    const key = JSON.stringify([row.transaction_id, row.created_at, row.kind, row.charge_event_id]);
    const existing = groups.get(key);
    if (existing) {
      existing.nominal += Number(row.amount);
      if (!existing.metode.some((method) => method.toLowerCase() === row.method.toLowerCase())) {
        existing.metode.push(row.method);
      }
    } else {
      groups.set(key, {
        id: row.id,
        transactionId: row.transaction_id,
        nominal: Number(row.amount),
        metode: [row.method],
        kind: row.kind,
        waktu: row.created_at,
        chargeEventId: row.charge_event_id,
      });
    }
  }
  return [...groups.values()].sort((a, b) => Date.parse(b.waktu) - Date.parse(a.waktu));
}

/** Return a special type ONLY when the stored payment or linked charge proves it. */
export function dashboardPaymentType(
  paymentKind: string,
  linkedChargeKind: string | null,
  scheduledCheckIn: string | null,
  startedAt: string | null,
): string {
  const normalized = (linkedChargeKind || paymentKind).toLowerCase().replace(/[^a-z]/g, "");
  if (normalized === "extend") return "Extend";
  if (normalized === "overtime") return "Overtime";
  if (normalized === "extraguest") return "ExtraGuest";
  if (paymentKind.toLowerCase() === "dp" || scheduledCheckIn) return "Booking";
  if (startedAt) return "Walk-in";
  return "Pembayaran";
}
