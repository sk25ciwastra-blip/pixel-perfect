/** Official 15-minute grace counted from transactions.ends_at, never Check-in or a
 * manually guessed package time. Server has the authoritative enforcement. */
export const CHECKOUT_GRACE_MS = 15 * 60_000;
export const OVERTIME_HOURLY_RUPIAH = 50_000;

export function checkoutTimeWindow(endsAt: string | null | undefined, nowMs: number) {
  const deadline = endsAt ? Date.parse(endsAt) : NaN;
  const known = Number.isFinite(deadline) && Number.isFinite(nowMs);
  if (!known) return {
    known: false, overdue: true, inGrace: false,
    graceEnd: null as string | null, overtimeMinutes: 0, startedHours: 0,
  };
  const graceEndMs = deadline + CHECKOUT_GRACE_MS;
  const overdue = nowMs > graceEndMs;
  const overtimeMinutes = overdue ? Math.ceil((nowMs-graceEndMs)/60_000) : 0;
  return {
    known: true, overdue,
    inGrace: nowMs > deadline && !overdue,
    graceEnd: new Date(graceEndMs).toISOString(),
    overtimeMinutes,
    startedHours: overdue ? Math.ceil((nowMs-graceEndMs)/3_600_000) : 0,
  };
}
