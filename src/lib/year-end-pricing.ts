// One-off, check-in-based tariffs. UTC literals correspond to WIB (UTC+07:00).
export const NY_START = Date.parse('2026-12-31T00:00:00+07:00');
export const NY_END = Date.parse('2027-01-01T05:00:00+07:00');
const rates: Record<number, readonly [number, number, number]> = {
  120: [100000, 110000, 120000],
  240: [120000, 130000, 140000],
  360: [140000, 150000, 160000],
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
