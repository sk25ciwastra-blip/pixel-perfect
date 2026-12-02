import { expect, test } from 'bun:test';
import { financeExpensePeriodWib, financeMonthWibToday, financeShiftMonth } from '../src/lib/finance-expense-period';

test('30 Nov and 1 Dec WIB map to distinct exact UTC ranges, including midnight', () => {
  expect(financeExpensePeriodWib('2026-11','2026-11-30')).toEqual({
    startIso: '2026-11-29T17:00:00.000Z',
    endIso: '2026-11-30T17:00:00.000Z',
  });
  expect(financeExpensePeriodWib('2026-12','2026-12-01')).toEqual({
    startIso: '2026-11-30T17:00:00.000Z',
    endIso: '2026-12-01T17:00:00.000Z',
  });
  expect(financeExpensePeriodWib('2026-11')).toEqual({
    startIso: '2026-10-31T17:00:00.000Z',
    endIso: '2026-11-30T17:00:00.000Z',
  });
});
test('finance history month controls work over year boundaries', () => {
  expect(financeShiftMonth('2026-12',1)).toBe('2027-01');
  expect(financeShiftMonth('2026-01',-1)).toBe('2025-12');
  expect(financeMonthWibToday(new Date('2026-12-01T17:01:00Z'))).toBe('2026-12');
});
test('reject mismatched, impossible or malformed dates', () => {
  expect(() => financeExpensePeriodWib('2026-11','2026-12-01')).toThrow();
  expect(() => financeExpensePeriodWib('2026-11','2026-11-31')).toThrow();
  expect(() => financeExpensePeriodWib('2026-02','2026-02-29')).toThrow();
  expect(financeExpensePeriodWib('2028-02','2028-02-29').startIso).toBe('2028-02-28T17:00:00.000Z');
  expect(() => financeExpensePeriodWib('not-month')).toThrow();
});
