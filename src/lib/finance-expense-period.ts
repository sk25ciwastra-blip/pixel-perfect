/** Convert an Indonesian calendar month/day to an exact [start,end) UTC
 * window. Baturaden 25 Homestay financial history always uses WIB (UTC+7),
 * including when the visitor's browser is in a different timezone.
 */
export function financeExpensePeriodWib(month: string, day = ''): { startIso: string; endIso: string } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Pilih bulan yang valid.');
  const [yearText, monthText] = month.split('-');
  const year = Number(yearText), mo = Number(monthText);
  if (year < 2020 || year > 2100) throw new Error('Tahun belum valid.');
  const startMonth = new Date(Date.UTC(year, mo - 1, 1, -7)).toISOString();
  const endMonth = new Date(Date.UTC(year, mo, 1, -7)).toISOString();
  if (!day) return { startIso: startMonth, endIso: endMonth };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !day.startsWith(month + '-')) {
    throw new Error('Tanggal harus berada pada bulan yang dipilih.');
  }
  const start = new Date(day + 'T00:00:00+07:00');
  if (!Number.isFinite(start.getTime()) || start.toISOString() < startMonth || start.toISOString() >= endMonth ||
      new Date(start.getTime() + 7 * 3600_000).toISOString().slice(0, 10) !== day) {
    throw new Error('Tanggal tidak valid.');
  }
  return { startIso: start.toISOString(), endIso: new Date(start.getTime() + 86_400_000).toISOString() };
}

export function financeMonthWibToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).formatToParts(now);
  return parts.find(p => p.type === 'year')?.value + '-' + parts.find(p => p.type === 'month')?.value;
}

export function financeShiftMonth(month: string, delta: number) {
  const [year, mm] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year!, mm! - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

/** YYYY-MM-DD recorded in the B25 operating timezone (WIB), not the phone timezone. */
export function financeExpenseDayWib(date: Date | string = new Date()) {
  const instant = typeof date === 'string' ? new Date(date) : date;
  if (!Number.isFinite(instant.getTime())) throw new Error('Waktu pengeluaran tidak valid');
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? '';
  return [get('year'),get('month'),get('day')].join('-');
}

/** Human-readable daily navigation date, with standard UI typography. */
export function financeExpenseDayLabel(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Tanggal pengeluaran tidak valid');
  return new Date(day + 'T12:00:00+07:00').toLocaleDateString('id-ID', {
    timeZone:'Asia/Jakarta', weekday:'long', day:'numeric', month:'long', year:'numeric',
  });
}

/** Move by a calendar day in WIB, including empty dates and month/year edges. */
export function financeShiftExpenseDay(day: string, delta: number): string {
  financeExpensePeriodWib(day.slice(0, 7), day);
  if (!Number.isSafeInteger(delta) || Math.abs(delta) > 366) throw new Error('Perubahan hari tidak valid.');
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + delta);
  const shifted = date.toISOString().slice(0, 10);
  financeExpensePeriodWib(shifted.slice(0, 7), shifted);
  return shifted;
}

/** Preserve the chosen day-of-month where possible when changing month.
 * Clamp invalid day numbers (e.g. 31 -> 30) and never select a future WIB day.
 */
export function financeExpenseDayForMonth(day: string, month: string, today: string): string {
  financeExpensePeriodWib(day.slice(0, 7), day);
  financeExpensePeriodWib(today.slice(0, 7), today);
  if (!/^\\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Pilih bulan yang valid.');
  const [year, monthNumber] = month.split('-').map(Number);
  if (year! < 2020 || year! > 2100) throw new Error('Tahun belum valid.');
  const lastDate = new Date(Date.UTC(year!, monthNumber!, 0)).getUTCDate();
  const proposed = month + '-' + String(Math.min(Number(day.slice(8, 10)), lastDate)).padStart(2, '0');
  const limited = proposed > today ? today : proposed;
  financeExpensePeriodWib(limited.slice(0, 7), limited);
  return limited;
}
