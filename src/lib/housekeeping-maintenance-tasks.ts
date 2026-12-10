import { maintenanceIsDue } from './maintenance-calendar';

export type MaintenanceKind = 'linen' | 'fan' | 'toilet';
export type MaintenanceTask = {
  key: string;
  workType: MaintenanceKind;
  roomId: string | null;
  locationCode: string;
  label: string;
  intervalDays: number;
  roomStatus?: string;
  reason: 'checkout' | 'stay' | 'scheduled' | 'early';
  blocked: boolean;
  last?: { operational_date: string; performed_at: string; performed_by_name: string };
};
export type MaintenanceRoom = {
  id: string; room_number: string; room_type_id: string; status: string; active: boolean;
};
export type MaintenanceHistory = {
  work_type: string; location_code: string; operational_date: string;
  performed_at: string; performed_by_name: string; room_id: string | null;
};
export type MaintenanceTransaction = {
  room_id: string; status: string; started_at: string | null; checked_out_at: string | null;
};
export type MaintenanceIssue = {
  room_id: string | null; category: string; description: string; status: string; created_at: string;
};
export const toiletLocations = [
  { locationCode: 'Toilet Lantai 2 · Kiri', intervalDays: 1 },
  { locationCode: 'Toilet Lantai 2 · Kanan', intervalDays: 1 },
  { locationCode: 'Toilet Lantai 1 · Kiri', intervalDays: 15 },
  { locationCode: 'Toilet Lantai 1 · Kanan', intervalDays: 15 },
  { locationCode: 'Toilet Superior B · 02', intervalDays: 1 },
  { locationCode: 'Toilet Superior B · 03', intervalDays: 1 },
  { locationCode: 'Toilet Superior B · 04', intervalDays: 1 },
] as const;
export const maintenanceNames: Record<MaintenanceKind, string> = {
  linen: 'Ganti Sprei', fan: 'Perawatan Kipas', toilet: 'Perawatan Toilet',
};
const FORTY_EIGHT_HOURS = 48 * 60 * 60 * 1000;
const getTime = (value?: string | null) => value ? Date.parse(value) : NaN;

/**
 * Read-only derived tasks. The checkout/stay rules are NOT a replacement for
 * the server-side readiness gate and guest-authorized occupied-room access.
 */
export function deriveMaintenanceTasks(args: {
  rooms: MaintenanceRoom[];
  roomTypeNames: Record<string, string>;
  maintenance: MaintenanceHistory[];
  transactions: MaintenanceTransaction[];
  issues: MaintenanceIssue[];
  todayWib: string;
  nowMs: number;
}): MaintenanceTask[] {
  const { rooms, roomTypeNames, maintenance, transactions, issues, todayWib, nowMs } = args;
  const latest = new Map<string, MaintenanceHistory>();
  for (const record of maintenance) {
    const key = record.work_type + ':' + record.location_code;
    const previous = latest.get(key);
    if (!previous || getTime(record.performed_at) > getTime(previous.performed_at))
      latest.set(key, record);
  }
  const active = rooms.filter(room => room.active && room.room_number !== '01');
  const items: MaintenanceTask[] = [];
  for (const room of active) {
    for (const workType of ['linen', 'fan'] as const) {
      const locationCode = room.room_number;
      const last = latest.get(workType + ':' + locationCode);
      const performedAt = getTime(last?.performed_at);
      const roomTransactions = transactions.filter(row => row.room_id === room.id);
      const lastCheckout = roomTransactions
        .filter(row => row.status === 'check_out' && row.checked_out_at)
        .sort((a,b) => getTime(b.checked_out_at) - getTime(a.checked_out_at))[0];
      const activeStay = roomTransactions
        .filter(row => row.status === 'check_in' && row.started_at)
        .sort((a,b) => getTime(b.started_at) - getTime(a.started_at))[0];
      const checkoutTime = getTime(lastCheckout?.checked_out_at);
      const stayStarted = getTime(activeStay?.started_at);
      const pendingCheckout = workType === 'linen' && room.status !== 'occupied' &&
        Number.isFinite(checkoutTime) && (!Number.isFinite(performedAt) || performedAt < checkoutTime);
      const stayAnchor = Number.isFinite(performedAt) && performedAt > stayStarted ? performedAt : stayStarted;
      const stayDue = workType === 'linen' && room.status === 'occupied' &&
        Number.isFinite(stayAnchor) && nowMs - stayAnchor >= FORTY_EIGHT_HOURS;
      const earlyFan = workType === 'fan' && issues.some(issue =>
        issue.room_id === room.id && issue.status !== 'SELESAI' &&
        issue.category === 'kebersihan' && /kipas/i.test(issue.description) &&
        (!Number.isFinite(performedAt) || getTime(issue.created_at) > performedAt));
      const intervalDays = workType === 'linen' ? 2 : 14;
      const scheduled = maintenanceIsDue(last?.operational_date, intervalDays, todayWib);
      if (!pendingCheckout && !stayDue && !earlyFan && !scheduled) continue;
      // A historic linen date alone must not imply a fresh linen obligation
      // during occupied stays; the 48-hour event is the authoritative trigger.
      if (workType === 'linen' && room.status === 'occupied' && !stayDue) continue;
      const reason = pendingCheckout ? 'checkout' : stayDue ? 'stay' : earlyFan ? 'early' : 'scheduled';
      items.push({
        key: workType + ':' + room.id, workType, roomId: room.id, locationCode,
        label: maintenanceNames[workType] + ' · Kamar ' + room.room_number,
        intervalDays, roomStatus: room.status, reason,
        blocked: room.status === 'occupied',
        ...(last ? { last: { operational_date: last.operational_date,
          performed_at: last.performed_at, performed_by_name: last.performed_by_name } } : {}),
      });
    }
  }
  for (const location of toiletLocations) {
    const roomNumber = location.locationCode.split('·').at(-1)?.trim() ?? '';
    const room = location.locationCode.startsWith('Toilet Superior B')
      ? active.find(item => item.room_number === roomNumber &&
        roomTypeNames[item.room_type_id]?.trim().toLowerCase() === 'superior b') : undefined;
    const last = latest.get('toilet:' + location.locationCode);
    if (!maintenanceIsDue(last?.operational_date, location.intervalDays, todayWib)) continue;
    items.push({
      key: 'toilet:' + location.locationCode, workType: 'toilet',
      roomId: room?.id ?? null, locationCode: location.locationCode,
      label: location.locationCode, intervalDays: location.intervalDays,
      reason: 'scheduled', blocked: room?.status === 'occupied',
      ...(room ? { roomStatus: room.status } : {}),
      ...(last ? { last: { operational_date: last.operational_date,
        performed_at: last.performed_at, performed_by_name: last.performed_by_name } } : {}),
    });
  }
  const reasonOrder = (item: MaintenanceTask) => item.reason === 'checkout' ? 0 :
    item.reason === 'stay' ? 1 : item.reason === 'early' ? 2 : 3;
  return items.sort((a,b) =>
    Number(a.blocked) - Number(b.blocked) ||
    reasonOrder(a) - reasonOrder(b) ||
    a.label.localeCompare(b.label,'id',{numeric:true}));
}
