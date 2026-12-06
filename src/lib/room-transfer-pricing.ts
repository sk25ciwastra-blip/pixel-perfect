/**
 * Owner-approved room transfer fee policy (6 Dec 2026).
 *
 * This is ONLY a read-only quote and availability preflight. Financial
 * transactions and room changes MUST be performed by one server-validated,
 * locked/idempotent database RPC. A quote is not an authorization to move.
 */
export type RoomTransferStatus = 'booking' | 'check_in';
export type RoomPricingGroup = 'standard' | 'superior' | 'deluxe';
export type RoomTransferDirection = 'same' | 'down' | 'up';

const TIER: Record<RoomPricingGroup, number> = {
  standard: 1,
  superior: 2,
  deluxe: 3,
};

export type RoomTransferQuote = {
  status: RoomTransferStatus;
  direction: RoomTransferDirection;
  administrationFee: number;
  priceDifference: number;
  charge: number;
  refund: 0;
  /** Amount added to transactions.price_snapshot; never subtract original price. */
  invoiceIncrease: number;
};

export function roomTransferQuote(input: {
  status: RoomTransferStatus;
  sourceGroup: RoomPricingGroup;
  targetGroup: RoomPricingGroup;
  sourceRate: number;
  targetRate: number;
}): RoomTransferQuote {
  const { status, sourceGroup, targetGroup, sourceRate, targetRate } = input;
  if (status !== 'booking' && status !== 'check_in') throw new Error('Status pemindahan tidak valid');
  if (!(sourceGroup in TIER) || !(targetGroup in TIER)) throw new Error('Tipe kamar belum dipetakan');
  if (![sourceRate, targetRate].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new Error('Harga resmi kamar tidak tersedia');
  }
  const a = TIER[sourceGroup], b = TIER[targetGroup];
  const direction: RoomTransferDirection = a === b ? 'same' : b > a ? 'up' : 'down';
  const administrationFee = status === 'check_in' ? 15_000 : direction === 'up' ? 10_000 : 0;
  const priceDifference = direction === 'up' ? Math.max(0, targetRate - sourceRate) : 0;
  const charge = administrationFee + priceDifference;
  return { status, direction, administrationFee, priceDifference, charge, refund: 0, invoiceIncrease: charge };
}

export type TransferRoomCandidate = {
  id: string;
  room_number: string;
  room_type_id: string;
  status: string;
  active: boolean;
};
export type TransferOccupiedOrBooked = {
  id: string;
  room_id: string;
  status: string;
  scheduled_check_in: string | null;
  scheduled_check_out: string | null;
  started_at: string | null;
  ends_at: string | null;
};
function toTime(s: string | null | undefined) { return s ? Date.parse(s) : NaN; }
function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number) {
  return aStart < bEnd && aEnd > bStart;
}

/**
 * UI-only candidates for pre-arrival booking OR an ongoing occupied stay.
 * The server RPC must repeat all guards under room/transaction row locks and
 * conservatively extend the candidate interval if package timing requires it.
 */
export function eligibleTransferRooms(
  current: TransferOccupiedOrBooked | null | undefined,
  rooms: readonly TransferRoomCandidate[],
  transactions: readonly TransferOccupiedOrBooked[],
  nowMs: number,
): TransferRoomCandidate[] {
  if (!current || !['booking','check_in'].includes(current.status) || !Number.isFinite(nowMs)) return [];
  const source = rooms.find(room => room.id === current.room_id);
  if (!source || !source.active) return [];
  const inStay = current.status === 'check_in';
  const start = inStay ? nowMs : toTime(current.scheduled_check_in);
  const end = inStay ? toTime(current.ends_at) : toTime(current.scheduled_check_out);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
  return rooms.filter(target => {
    if (target.id === current.room_id || !target.active || target.status !== 'ready') return false;
    return !transactions.some(other => {
      if (other.id === current.id || other.room_id !== target.id) return false;
      if (other.status === 'check_in') return true; // even if overdue
      if (other.status !== 'booking') return false;
      const from = toTime(other.scheduled_check_in);
      const until = toTime(other.scheduled_check_out);
      return !Number.isFinite(from) || !Number.isFinite(until) || until <= from
        || overlaps(start, end, from, until);
    });
  }).sort((a,b) => a.room_number.localeCompare(b.room_number, 'id-ID', { numeric: true }));
}
