/** Authoritative stored checkout boundary for Booking and Walk-in.
 *
 * Walk-in transactions have no scheduled_check_out by design. Their
 * official checkout is transactions.ends_at, written by the booking/check-in
 * RPC (including fixed-window packages such as Paket Malam 22:00–08:00).
 * Never infer a deadline from the package name or the device clock.
 *
 * For pure-duration packages (P12/P24), ends_at follows actual check-in
 * and the official package duration. Keep scheduled_check_out only as booking
 * history; midnight-capped P2/P4/P6 preserve the tighter scheduled limit.
 */
export function batasCheckoutTransaksi(
  transaction: {
    ends_at: string | null;
    scheduled_check_out: string | null;
  },
  packageTimeMode?: string | null,
): string | null {
  const planned = transaction.scheduled_check_out;
  const actualDeadline = transaction.ends_at;
  if (
    planned && actualDeadline &&
    packageTimeMode === 'duration_midnight_cap' &&
    Date.parse(actualDeadline) > Date.parse(planned)
  ) return planned;
  return actualDeadline ?? planned;
}
