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
export function classifyGuestVisitsToday<T extends GuestStay>(rows: readonly T[], bounds: { startIso: string; endIso: string }) {
  const first = Date.parse(bounds.startIso);
  const after = Date.parse(bounds.endIso);
  const seen = new Set<string>();
  const guests = new Set<string>();
  const newVisits: T[] = [], returningVisits: T[] = [];
  const ordered = rows.filter(row => row.id && row.guest_id && row.started_at && !row.demo_archived_at
    && (row.status === 'check_in' || row.status === 'check_out')
    && Number.isFinite(Date.parse(row.started_at)) && Date.parse(row.started_at) < after)
    .sort((a,b) => Date.parse(a.started_at!) - Date.parse(b.started_at!) || a.id.localeCompare(b.id));
  for (const row of ordered) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (Date.parse(row.started_at!) >= first) {
      if (guests.has(row.guest_id)) returningVisits.push(row);
      else newVisits.push(row);
    }
    guests.add(row.guest_id);
  }
  return { newVisits, returningVisits };
}

export function countGuestVisitsToday(rows: readonly GuestStay[], bounds: { startIso: string; endIso: string }) {
  const result = classifyGuestVisitsToday(rows, bounds);
  return { newGuests: result.newVisits.length, returningGuests: result.returningVisits.length };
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

/** Advisory only: room must be ready and the active schedule must be complete.
 * A late booking, malformed window or an unresolved check-in blocks the room.
 * No next booking is represented by null, not an invented cutoff. */
export const dashboardRoomTypeLabels = ['Standard', 'Superior', 'Deluxe'] as const;
export type DashboardRoomSlot = { roomNumber: string; id: string; nextAt: number | null; roomType: typeof occupancyTypeLabels[number] };
export function dashboardRoomSlots(
  rooms: readonly { id: string; room_number: string; active: boolean; status: string; room_type_id: string }[],
  types: readonly { id: string; name: string }[],
  blocks: readonly { room_id: string; status: string; scheduled_check_in: string | null; scheduled_check_out: string | null; demo_archived_at?: string | null }[],
  now: number, complete: boolean,
) {
  if (!complete || !Number.isFinite(now)) return null;
  const groups = dashboardRoomTypeLabels.map(label => ({ label, slots: [] as DashboardRoomSlot[] }));
  const names = new Map(types.map(t => [t.id, t.name.trim().replace(/\s+/g,' ').toLowerCase()]));
  for (const room of rooms) {
    if (!room.active || room.status !== 'ready') continue;
    const roomType = occupancyTypeLabels.find(label => label.toLowerCase() === names.get(room.room_type_id));
    if (!roomType) continue;
    const group = groups.find(g => g.label === (roomType === 'Superior A' || roomType === 'Superior B' ? 'Superior' : roomType));
    if (!group) continue;
    let next = Infinity, blocked = false;
    for (const block of blocks) {
      if (block.room_id !== room.id || block.demo_archived_at) continue;
      if (block.status === 'check_in') { blocked = true; break; }
      if (block.status !== 'booking') continue;
      const start = Date.parse(block.scheduled_check_in ?? '');
      const end = Date.parse(block.scheduled_check_out ?? '');
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || start <= now) {
        blocked = true; break;
      }
      next = Math.min(next, start);
    }
    if (blocked || next - now < 60_000) continue;
    group.slots.push({ id: room.id, roomNumber: room.room_number, roomType, nextAt: Number.isFinite(next) ? next : null });
  }
  for (const group of groups) group.slots.sort((a,b) => a.roomNumber.localeCompare(b.roomNumber,'id',{numeric:true}));
  return groups;
}

export function dailyTransactionProgress(mode: 'weekday' | 'weekend' | null, walkIn: number | null, booking: number | null, extend: number | null) {
  const target = mode === 'weekday' ? 20 : mode === 'weekend' ? 30 : null;
  const actual = [walkIn,booking,extend].every(n => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0)
    ? walkIn! + booking! + extend! : null;
  return { target, actual, percentage: target !== null && actual !== null ? Math.round(actual / target * 100) : null };
}

/** Dashboard target ring: smoothly interpolate red → green; over target is lime. */
export function transactionProgressColor(percentage: number): string {
  if (percentage > 100) return '#7cff00';
  const colors = ['#ef4444', '#f97316', '#facc15', '#84cc16', '#35c77b'] as const;
  const position = Math.max(0, Number.isFinite(percentage) ? percentage : 0) / 25;
  const index = Math.floor(position);
  if (index >= colors.length - 1) return colors[4];
  const from = colors[index] ?? colors[0];
  const to = colors[index + 1] ?? colors[4];
  const fraction = position - index;
  const channel = (offset: number) => Math.round(
    parseInt(from.slice(offset, offset + 2), 16) * (1 - fraction) +
    parseInt(to.slice(offset, offset + 2), 16) * fraction,
  ).toString(16).padStart(2, '0');
  return '#' + [1, 3, 5].map(channel).join('');
}
