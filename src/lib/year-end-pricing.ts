// One-off, check-in-based tariffs. UTC literals correspond to WIB (UTC+07:00).
export const NY_START = Date.parse('2026-12-31T00:00:00+07:00');
export const NY_END = Date.parse('2027-01-02T00:00:00+07:00');
const rates: Record<number, readonly [number, number, number]> = {
  120: [100000, 110000, 120000],
  240: [140000, 150000, 160000],
  360: [180000, 190000, 200000],
  720: [340000, 350000, 360000],
  1440: [440000, 450000, 460000],
  600: [290000, 300000, 310000],
  450: [270000, 280000, 290000],
  1380: [380000, 390000, 400000],
};
export function isNewYearPricing(start: string | number | null | undefined): boolean {
  const instant = typeof start === 'number' ? start : start ? Date.parse(start) : NaN;
  return Number.isFinite(instant) && instant >= NY_START && instant < NY_END;
}
export function yearEndRoomPrice(durationMinutes: number | undefined, group: string, start: string | number | null | undefined, regularPrice: number): number {
  const groupIndex = group === 'standard' ? 0 : group === 'superior' ? 1 : group === 'deluxe' ? 2 : undefined;
  if (!isNewYearPricing(start) || durationMinutes == null || groupIndex === undefined) return regularPrice;
  return rates[durationMinutes]?.[groupIndex] ?? regularPrice;
}

/** Rate is fixed for the entire overtime episode by expiration of its grace window. */
export function yearEndOvertimeHourlyRate(deadline: string | null | undefined): number {
  const end = deadline ? Date.parse(deadline) : NaN;
  return isNewYearPricing(end + 15 * 60_000) ? 70_000 : 50_000;
}
/** Receipt rate comes from the actual recorded hours and charge, never today's tariff. */
export function recordedOvertimeBreakdown(total: number, hours: number | undefined) {
  if (hours === undefined || !Number.isSafeInteger(hours) || hours <= 0 ||
      !Number.isSafeInteger(total) || total <= 0) return null;
  const hourlyRate = total / hours;
  return hourlyRate === 50_000 || hourlyRate === 70_000 ? { hours, hourlyRate } : null;
}

// Presentation only: never change the persisted weekday/weekend enum or prices.
// Cutoffs come from registered migration journal 0032 and 0052. For old
// evidence we additionally require the exact frozen room charge and package.
export const NEW_YEAR_SEASON = 'New Year Edition';
const NY_INITIAL_END = Date.parse('2027-01-01T05:00:00+07:00');
const NY_INITIAL_RECORDED = 1798035300000;
const NY_EXTENDED_RECORDED = 1798643270808;
const namedDurations: Record<string, number> = {
  '2 jam':120,'4 jam':240,'6 jam':360,'12 jam':720,'24 jam':1440,
  pagi:450,malam:600,harian:1380,
};
export function newYearPackageDuration(name: unknown): number | undefined {
  return typeof name === 'string' ? namedDurations[name.trim().replace(/^paket\s+/i, '').toLowerCase()] : undefined;
}
function roomPricingGroup(name: unknown): string {
  if (typeof name !== 'string') return '';
  const n = name.trim().toLowerCase();
  return n === 'standard' ? 'standard' : /^superior(?: [ab])?$/.test(n) ? 'superior' : n === 'deluxe' ? 'deluxe' : '';
}
export function seasonLabel(mode: unknown): string | null {
  return mode === 'new_year' ? NEW_YEAR_SEASON : mode === 'weekday' ? 'Weekday' : mode === 'weekend' ? 'Weekend' : null;
}
export function quotedSeason(start: string | number | null | undefined, packageName: unknown, mode: unknown) {
  return isNewYearPricing(start) && newYearPackageDuration(packageName) !== undefined ? NEW_YEAR_SEASON : seasonLabel(mode);
}
export function recordedSeasonCode(input: {mode: unknown; start: unknown; recordedAt: unknown; packageName: unknown; roomType: unknown; basePrice: unknown}): 'weekday'|'weekend'|'new_year'|null {
  const fallback = input.mode === 'weekday' || input.mode === 'weekend' ? input.mode : null;
  // An explicit trusted season marker is permitted, but never derive it from the print time.
  if (input.mode === 'new_year') return 'new_year';
  const start = typeof input.start === 'string' ? Date.parse(input.start) : NaN;
  const recordedAt = typeof input.recordedAt === 'string' ? Date.parse(input.recordedAt) : NaN;
  if (!isNewYearPricing(start) || !Number.isFinite(recordedAt) || recordedAt < NY_INITIAL_RECORDED ||
      (start >= NY_INITIAL_END && recordedAt < NY_EXTENDED_RECORDED)) return fallback;
  const duration = newYearPackageDuration(input.packageName);
  const group = roomPricingGroup(input.roomType);
  const expected = yearEndRoomPrice(duration, group, start, -1);
  const legacyIndex = group === 'standard' ? 0 : group === 'superior' ? 1 : group === 'deluxe' ? 2 : -1;
  const legacy = duration === 240 ? [120000,130000,140000][legacyIndex] : duration === 360 ? [140000,150000,160000][legacyIndex] : undefined;
  return Number.isSafeInteger(input.basePrice) && expected > 0 && (input.basePrice === expected || input.basePrice === legacy) ? 'new_year' : fallback;
}
export function receiptSeasonCode(s: Record<string,unknown>) {
  const read = (raw: unknown) => raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string,unknown> : {};
  const current = read(s['current_payment']);
  const history = Array.isArray(s['payment_history']) ? s['payment_history'].map(read) : [];
  // First original payment, including DP, not a later settlement or reprint time.
  const timestamps = [...history,current].filter(p=>!p['charge_kind']).map(p=>p['created_at']).concat(s['verified_transaction_created_at'])
    .filter((v):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))).sort((a,b)=>Date.parse(a)-Date.parse(b));
  const amount = s['total_bill'];
  const charges = [s['extra_guest_charge']??0,s['room_transfer_charge']??0,s['extend_charge']??0,s['overtime_charge']??0];
  const basePrice = typeof amount==='number' && charges.every(v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0)
    ? amount-(charges as number[]).reduce((a,b)=>a+b,0) : undefined;
  const actions=Array.isArray(s['verified_stay_actions'])?s['verified_stay_actions'].map(read):[read(s['verified_charge_details'])];
  const extend=actions.find(a=>a['kind']==='extend');
  if(extend) {
    const move=actions.find(a=>a['kind']==='room_transfer');
    return recordedSeasonCode({mode:s['day_mode']??s['season'],start:extend['deadline_before'],recordedAt:current['created_at'],
      packageName:extend['extend_package'],roomType:move?.['target_type']??read(s['room'])['type'],basePrice:extend['event_amount']});
  }
  return recordedSeasonCode({mode:s['day_mode']??s['season'],start:s['transaction_type']==='BOOKING'?s['scheduled_check_in']:s['actual_check_in'],
    recordedAt:timestamps[0],packageName:s['package'],roomType:read(s['room'])['type'],basePrice});
}

/** Extend starts at the previous checkout deadline, not the current clock. */
export function newYearExtendAllowed(minutes: number, deadline: string | null): boolean {
  if (!deadline || !Number.isFinite(Date.parse(deadline))) return false;
  if (!isNewYearPricing(deadline)) return true;
  const wib = new Date(Date.parse(deadline) + 7 * 3600000);
  const minute = wib.getUTCHours() * 60 + wib.getUTCMinutes();
  return minutes === 240 ? minute >= 240 && minute <= 1260 : minutes === 360 ? minute >= 300 && minute <= 1140 : true;
}
