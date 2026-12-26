import { isRoomAvailableForSlot, type BookableRoom, type RoomBlock, type StayWindow } from './booking-slot-availability';

type Candidate = BookableRoom & { room_number: string };
type RankedRoom<T> = { room: T; nextBookingMs: number | null; projected: boolean; gapMs: number };
/** Read-only ranking of full-duration candidates. Caller must establish complete
 * schedule visibility; incomplete reads return no recommendation. Existing
 * server validation remains authoritative. Limited stays are not ranked here. */
export function rankRoomsForSlot<T extends Candidate>(
  rooms: readonly T[], transactions: readonly RoomBlock[],
  roomTypeId: string, slot: StayWindow, scheduled: boolean, scheduleComplete: boolean,
): RankedRoom<T>[] {
  if (!scheduleComplete || !Number.isFinite(slot.startMs) ||
      !Number.isFinite(slot.endMs) || slot.endMs <= slot.startMs) return [];
  const ranked: RankedRoom<T>[] = [];
  for (const room of rooms) {
    if (room.room_type_id !== roomTypeId ||
        !isRoomAvailableForSlot(room, slot, transactions, scheduled)) continue;
    let next = Infinity;
    let previous = -Infinity;
    let unresolved = false;
    for (const tx of transactions) {
      if (tx.room_id !== room.id || tx.demo_archived_at) continue;
      if (tx.status === 'check_in') {
        const end = Date.parse(tx.ends_at ?? tx.scheduled_check_out ?? '');
        if (!scheduled) unresolved = true;
        previous = Math.max(previous, end);
      } else if (tx.status === 'booking') {
        const start = Date.parse(tx.scheduled_check_in ?? '');
        if (!scheduled && start <= slot.startMs) unresolved = true;
        if (start >= slot.endMs) next = Math.min(next, start);
      }
    }
    if (unresolved) continue;
    const projected = room.status === 'occupied';
    ranked.push({ room, projected, nextBookingMs: Number.isFinite(next) ? next : null,
      gapMs: scheduled ? slot.startMs - previous : next - slot.endMs });
  }
  return ranked.sort((a,b) => {
    if (scheduled && a.projected !== b.projected) return a.projected ? -1 : 1;
    if (a.gapMs !== b.gapMs) return a.gapMs < b.gapMs ? -1 : 1;
    return a.room.room_number.localeCompare(b.room.room_number, 'id', { numeric: true }) ||
      a.room.id.localeCompare(b.room.id);
  });
}
