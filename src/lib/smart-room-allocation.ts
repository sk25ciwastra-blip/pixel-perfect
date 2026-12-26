import {
  isRoomAvailableForSlot, previewWalkInBeforeBooking, packageStayWindow,
  type BookableRoom, type RoomBlock, type StayWindow, type BookablePackage,
} from './booking-slot-availability';

type Candidate = BookableRoom & { room_number: string };
type RankedRoom<T> = {
  room: T; nextBookingMs: number | null; projected: boolean; gapMs: number;
  limited: boolean; availableMinutes: number;
};
type ScheduleBlock = RoomBlock & { id: string };

function compare<T extends Candidate>(a: RankedRoom<T>, b: RankedRoom<T>, scheduled: boolean) {
  if (a.limited !== b.limited) return a.limited ? 1 : -1;
  if (a.limited && a.availableMinutes !== b.availableMinutes) return b.availableMinutes - a.availableMinutes;
  if (scheduled && a.projected !== b.projected) return a.projected ? -1 : 1;
  if (a.gapMs !== b.gapMs) return a.gapMs < b.gapMs ? -1 : 1;
  return a.room.room_number.localeCompare(b.room.room_number, 'id', { numeric: true }) ||
    a.room.id.localeCompare(b.room.id);
}

/** Advisory only. A missing or partial schedule never produces a recommendation. */
export function rankRoomsForSlot<T extends Candidate>(
  rooms: readonly T[], transactions: readonly RoomBlock[],
  roomTypeId: string, slot: StayWindow, scheduled: boolean, scheduleComplete: boolean,
  nowMs: number,
): RankedRoom<T>[] {
  if (!scheduleComplete || !roomTypeId || !Number.isFinite(nowMs) ||
      !Number.isFinite(slot.startMs) || !Number.isFinite(slot.endMs) || slot.endMs <= slot.startMs) return [];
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
        if (!scheduled || end <= nowMs) unresolved = true;
        if (end <= slot.startMs) previous = Math.max(previous, end);
      } else if (tx.status === 'booking') {
        const start = Date.parse(tx.scheduled_check_in ?? '');
        const end = Date.parse(tx.scheduled_check_out ?? '');
        if (start <= nowMs || (!scheduled && start <= slot.startMs)) unresolved = true;
        if (end <= slot.startMs) previous = Math.max(previous, end);
        if (start >= slot.endMs) next = Math.min(next, start);
      }
    }
    if (unresolved) continue;
    ranked.push({ room, projected: room.status === 'occupied',
      nextBookingMs: Number.isFinite(next) ? next : null,
      gapMs: scheduled ? slot.startMs - previous : next - slot.endMs,
      limited: false, availableMinutes: Math.floor((slot.endMs - slot.startMs) / 60000) });
  }
  return ranked.sort((a, b) => compare(a, b, scheduled));
}

/** Before package choice, compare eligible windows without selecting a package.
 * Once selected, rank only that package. Full stays always outrank limited stays.
 * Limited candidates exist only when the existing backend readiness gate permits them. */
export function rankRoomOptions<T extends Candidate>(
  rooms: readonly T[], transactions: readonly ScheduleBlock[], roomTypeId: string,
  packages: readonly BookablePackage[], selectedPackageId: string, startMs: number,
  scheduled: boolean, scheduleComplete: boolean, limitedEnabled: boolean,
  priceFor: (typeId: string, packageId: string) => number, nowMs: number,
): RankedRoom<T>[] {
  if (!scheduleComplete || !roomTypeId) return [];
  const best = new Map<string, RankedRoom<T>>();
  for (const pkg of packages) {
    if (selectedPackageId && pkg.id !== selectedPackageId) continue;
    if (!(priceFor(roomTypeId, pkg.id) > 0)) continue;
    const slot = packageStayWindow(pkg, startMs);
    if (!slot) continue;
    const full = rankRoomsForSlot(rooms, transactions, roomTypeId, slot, scheduled, true, nowMs);
    const options = [...full];
    if (!scheduled && limitedEnabled) {
      for (const room of rooms) {
        if (room.room_type_id !== roomTypeId || full.some(row => row.room.id === room.id)) continue;
        const preview = previewWalkInBeforeBooking(room, slot, transactions);
        if (preview.kind !== 'limited' || preview.availableMinutes <= 0 || preview.window.endMs <= nowMs) continue;
        options.push({room, projected:false, limited:true, nextBookingMs:preview.window.endMs,
          gapMs:0, availableMinutes:preview.availableMinutes});
      }
    }
    for (const option of options) {
      const prior = best.get(option.room.id);
      if (!prior || compare(option, prior, scheduled) < 0) best.set(option.room.id, option);
    }
  }
  return [...best.values()].sort((a, b) => compare(a, b, scheduled));
}

/** Use a counted, single active-schedule snapshot; capped/unknown counts fail closed. */
export function completeSchedule<T>(rows: T[] | null, count: number | null): rows is T[] {
  return Array.isArray(rows) && Number.isSafeInteger(count) && count === rows.length;
}

/** Show only a known positive gap before an actual future Booking.
 * Occupied rooms are projected, never advertised as ready. */
export function roomGapBeforeNextBooking(
  room: BookableRoom, blocks: readonly ScheduleBlock[], nowMs: number, complete: boolean,
) {
  if (!complete || !room.active || !Number.isFinite(nowMs) ||
      !['ready','occupied'].includes(room.status)) return null;
  const active = blocks.filter(tx => tx.room_id === room.id && !tx.demo_archived_at);
  const stays = active.filter(tx => tx.status === 'check_in');
  if (room.status === 'ready' && stays.length) return null;
  if (room.status === 'occupied' && stays.length !== 1) return null;
  const projected = room.status === 'occupied';
  const start = projected ? Date.parse(stays[0]?.ends_at ?? stays[0]?.scheduled_check_out ?? '') : nowMs;
  if (!Number.isFinite(start) || start < nowMs) return null;
  if (projected) {
    const ci = Date.parse(stays[0]?.started_at ?? stays[0]?.scheduled_check_in ?? '');
    if (!Number.isFinite(ci) || ci >= start || ci > nowMs) return null;
  }
  let next: ScheduleBlock | undefined;
  let nextMs = Infinity;
  for (const tx of active) {
    if (tx.status !== 'booking') continue;
    const ci = Date.parse(tx.scheduled_check_in ?? '');
    const co = Date.parse(tx.scheduled_check_out ?? '');
    if (!Number.isFinite(ci) || !Number.isFinite(co) || co <= ci || ci <= nowMs || ci <= start) return null;
    if (ci < nextMs) { next = tx; nextMs = ci; }
  }
  if (!next || nextMs - start < 60000) return null;
  return { bookingId: next.id, nextBookingMs: nextMs, minutes: Math.floor((nextMs - start)/60000), projected };
}
