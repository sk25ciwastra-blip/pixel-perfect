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

/** A guest is new on the first actual check-in, not when a profile or booking is created.
 * A subsequent stay (including another check-in on the same WIB day) is returning.
 */
export type GuestStay = DailyStay & { guest_id: string; status: string };
export function countGuestVisitsToday(rows: readonly GuestStay[], bounds: { startIso: string; endIso: string }) {
  const first = Date.parse(bounds.startIso);
  const after = Date.parse(bounds.endIso);
  const seen = new Set<string>();
  const guests = new Set<string>();
  let newGuests = 0, returningGuests = 0;
  const ordered = rows.filter(row => row.id && row.guest_id && row.started_at && !row.demo_archived_at
    && (row.status === 'check_in' || row.status === 'check_out')
    && Number.isFinite(Date.parse(row.started_at)) && Date.parse(row.started_at) < after)
    .sort((a,b) => Date.parse(a.started_at!) - Date.parse(b.started_at!) || a.id.localeCompare(b.id));
  for (const row of ordered) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (Date.parse(row.started_at!) >= first) {
      if (guests.has(row.guest_id)) returningGuests++;
      else newGuests++;
    }
    guests.add(row.guest_id);
  }
  return { newGuests, returningGuests };
}

export const occupancyTypeLabels = ['Standard', 'Superior A', 'Superior B', 'Deluxe'] as const;
export function unoccupiedRoomsByType(
  rooms: readonly { id: string; active: boolean; status: string; room_type_id: string | null }[],
  types: readonly { id: string; name: string }[],
) {
  const result = occupancyTypeLabels.map(label => ({ label, count: 0 }));
  const labels = new Map(types.map(type => [type.id, type.name.trim().replace(/\s+/g, ' ').toLowerCase()]));
  const active = rooms.filter(room => room.active);
  for (const room of active) {
    if (room.status === 'occupied') continue;
    const group = result.find(entry => entry.label.toLowerCase() === labels.get(room.room_type_id ?? ''));
    if (!group) return null; // Do not show incomplete type totals as complete.
    group.count++;
  }
  return result;
}
