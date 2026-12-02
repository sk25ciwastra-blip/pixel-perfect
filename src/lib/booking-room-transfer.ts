/** Candidate selection for Booking room transfers.
 * This is a READ-ONLY UI preflight. The PostgreSQL RPC MUST repeat all checks
 * under row locks, because room/booking status can change at any moment.
 *
 * Transfers are deliberately same-room-type to preserve the settled price;
 * a different category is not an implicit free upgrade/downgrade.
 */
export type TransferRoom = {
  id: string;
  room_number: string;
  room_type_id: string;
  status: string;
  active: boolean;
};
export type TransferBooking = {
  id: string;
  room_id: string;
  status: string;
  scheduled_check_in: string | null;
  scheduled_check_out: string | null;
  started_at: string | null;
  ends_at: string | null;
};
function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number) {
  return aStart < bEnd && aEnd > bStart;
}
function safeTimestamp(value: string | null | undefined) {
  return value ? Date.parse(value) : NaN;
}

export function bookingTransferCandidates(
  current: TransferBooking | null | undefined,
  rooms: ReadonlyArray<TransferRoom>,
  transactions: ReadonlyArray<TransferBooking>,
): TransferRoom[] {
  if (!current || current.status !== 'booking') return [];
  const sourceRoom = rooms.find(room => room.id === current.room_id);
  const start = safeTimestamp(current.scheduled_check_in);
  const end = safeTimestamp(current.scheduled_check_out);
  if (!sourceRoom || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];

  return rooms.filter(room => {
    if (room.id === sourceRoom.id || !room.active || room.status !== 'ready'
        || room.room_type_id !== sourceRoom.room_type_id) return false;
    return !transactions.some(other => {
      if (other.id === current.id || other.room_id !== room.id) return false;
      if (other.status === 'check_in') {
        // Any active occupant blocks a move even if its deadline has passed.
        return true;
      }
      if (other.status !== 'booking') return false;
      const theirStart = safeTimestamp(other.scheduled_check_in);
      const theirEnd = safeTimestamp(other.scheduled_check_out);
      // Unknown dates fail closed to avoid silently double-booking a room.
      return !Number.isFinite(theirStart) || !Number.isFinite(theirEnd)
        || overlaps(start, end, theirStart, theirEnd);
    });
  }).sort((a,b) => a.room_number.localeCompare(b.room_number, 'id-ID', { numeric: true }));
}
