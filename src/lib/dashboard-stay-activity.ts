/** WIB day boundaries for occupancy/sales event reporting.
 *  Jakarta UTC+07 has no DST; always count events within [start, next start).
 */
export function wibDayBounds(now: Date | number | string): { key: string; startIso: string; endIso: string } {
  const date = new Date(now);
  if (!Number.isFinite(date.getTime())) throw new Error('Tanggal pelaporan tidak valid');
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const year = parts.find(part => part.type === 'year')?.value;
  const month = parts.find(part => part.type === 'month')?.value;
  const day = parts.find(part => part.type === 'day')?.value;
  if (!year || !month || !day) throw new Error('Tanggal WIB belum tersedia');
  const key = `${year}-${month}-${day}`;
  const start = new Date(`${key}T00:00:00+07:00`);
  return { key, startIso: start.toISOString(), endIso: new Date(start.getTime() + 86_400_000).toISOString() };
}

export type DailyStay = { id: string; started_at: string | null; demo_archived_at?: string | null };
/** A check-in is one sale, even if DP, balance, or split payments exist.
 *  Includes rooms checked out later on the same day.
 */
export function countNewStaysToday(rows: readonly DailyStay[], bounds: { startIso: string; endIso: string }): number {
  const first = Date.parse(bounds.startIso);
  const after = Date.parse(bounds.endIso);
  const ids = new Set<string>();
  for (const item of rows) {
    if (!item.id || !item.started_at || item.demo_archived_at) continue;
    const timestamp = Date.parse(item.started_at);
    if (Number.isFinite(timestamp) && timestamp >= first && timestamp < after) ids.add(item.id);
  }
  return ids.size;
}

/** Each persisted 'extend' charge event is an additional rental activity.
 *  Do not group by room, transaction, payments, or charged amount.
 */
export function stayActivityTotals(newStays: number, extendEvents: number) {
  if (![newStays, extendEvents].every(Number.isSafeInteger) || newStays < 0 || extendEvents < 0) {
    throw new Error('Hitungan aktivitas sewa tidak valid');
  }
  return { newStays, extendEvents, total: newStays + extendEvents };
}
