/** Owner-approved DP/settlement display. Payments come from the authorized ledger;
 * this helper NEVER changes the amount charged or the booking lifecycle. */
export type BookingLedgerPayment = { amount: number; kind: string };
export function rincianPembayaranBooking(totalTagihan: number, payments: readonly BookingLedgerPayment[]) {
  if (!Number.isFinite(totalTagihan) || totalTagihan < 0) throw new Error('Total Booking tidak valid');
  let dp = 0, pelunasan = 0;
  for (const payment of payments) {
    const amount = Number(payment.amount);
    if (!Number.isFinite(amount) || amount < 0) throw new Error('Nominal pembayaran tidak valid');
    if (payment.kind === 'dp') dp += amount;
    else pelunasan += amount;
  }
  const sudahDibayar = dp + pelunasan;
  return { totalTagihan, dp, pelunasan, sudahDibayar,
    sisa: Math.max(0, totalTagihan - sudahDibayar),
    kelebihan: Math.max(0, sudahDibayar - totalTagihan) };
}
