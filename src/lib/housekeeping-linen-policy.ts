/** Official Baturaden 25 linen policy: strictly 72 elapsed hours, NOT calendar days. */
export const LINEN_LIMIT_HOURS = 72;
export const LINEN_LIMIT_MS = LINEN_LIMIT_HOURS * 60 * 60 * 1000;

export type LinenChoice = 'still_clean' | 'changed';
export type LinenReading = {
  server_now: string;
  last_changed_at: string | null;
  last_changed_by: string | null;
  deadline: string | null;
  last_choice: LinenChoice | null;
  last_result: 'passed' | 'needs_action' | null;
  last_inspected_at: string | null;
  last_inspected_by: string | null;
};

export function linenAgeMs(lastChangedAt: string | null | undefined, nowMs: number) {
  if (!lastChangedAt) return null;
  const timestamp = Date.parse(lastChangedAt);
  if (!Number.isFinite(timestamp) || timestamp > nowMs) return null;
  return nowMs - timestamp;
}

export function canMarkLinenClean(lastChangedAt: string | null | undefined, nowMs: number) {
  const age = linenAgeMs(lastChangedAt, nowMs);
  return age !== null && age < LINEN_LIMIT_MS;
}

export function linenDeadline(lastChangedAt: string | null | undefined) {
  if (!lastChangedAt) return null;
  const timestamp = Date.parse(lastChangedAt);
  return Number.isFinite(timestamp) ? new Date(timestamp + LINEN_LIMIT_MS).toISOString() : null;
}
