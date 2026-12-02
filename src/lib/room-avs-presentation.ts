/**
 * AVS is a presentation-only indicator for the Status Kamar dashboard table.
 *
 * Green: occupied before checkout deadline.
 * Yellow: first 15 minutes AFTER checkout deadline (visual grace period).
 * Red: 15 minutes or more AFTER checkout deadline.
 * Blue: scheduled Booking; purple: late Booking; red: expired Booking.
 *
 * Never use this helper to decide charges, checkout eligibility, finance,
 * Booking cancellation, or room status. Those remain server-authoritative.
 */
export const ROOM_AVS_GRACE_MS = 15 * 60 * 1000;

export type RoomAvsState =
  | 'occupied'
  | 'grace'
  | 'overtime'
  | 'booking'
  | 'late'
  | 'expired'
  | 'unknown';

export function roomAvsPresentation(
  isOccupied: boolean,
  endAt: string | null | undefined,
  nowMs: number,
  bookingStatus?: string,
): RoomAvsState {
  if (!isOccupied) {
    if (bookingStatus === 'late') return 'late';
    if (bookingStatus === 'expired') return 'expired';
    if (bookingStatus === 'booking') return 'booking';
    return 'unknown';
  }
  const endMs = endAt ? Date.parse(endAt) : NaN;
  if (!Number.isFinite(endMs) || !Number.isFinite(nowMs)) return 'unknown';
  if (nowMs < endMs) return 'occupied';
  return nowMs - endMs < ROOM_AVS_GRACE_MS ? 'grace' : 'overtime';
}
