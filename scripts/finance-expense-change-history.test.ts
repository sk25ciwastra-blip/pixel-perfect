import { expect, test } from 'bun:test';
import { expenseChangesForWibDay, parseFinanceExpenseChanges, FINANCE_EXPENSE_AUDIT_RPC_LIMIT } from '../src/lib/finance-expense-change-history';
import { financeExpenseDayWib } from '../src/lib/finance-expense-period';

const original = {
  amount: 73000, method: 'CASH', category: 'OPEX', note: 'Belanja sayur — Toko pasar',
  created_at: '2026-12-08T01:30:00.000Z',
};
const update = {
  ...original, amount: 70000, note: 'Belanja sayur — Koreksi harga',
};
const edit = {
  id: 'audit-edit', expense_id: 'same-expense', expense_number: 'BTRDEXP-000114',
  operation: 'EDIT', reason: 'Koreksi harga', actor_id: 'employee-a',
  recorded_at: '2026-12-08T17:10:00.000Z',
  before_snapshot: original, after_snapshot: update,
};
const deletion = {
  id: 'audit-delete', expense_id: 'deleted-expense', expense_number: 'BTRDEXP-000115',
  operation: 'DELETE', reason: 'Pengeluaran duplikat', actor_id: 'employee-b',
  recorded_at: '2026-12-08T18:12:00.000Z',
  before_snapshot: original, after_snapshot: null,
};
const previousDay = {
  ...edit, id: 'audit-prev-day', recorded_at: '2026-12-08T16:59:59.000Z',
};

test('WIB midnight determines the correction day, not browser timezone or original expense date', () => {
  expect(financeExpenseDayWib(previousDay.recorded_at)).toBe('2026-12-08');
  expect(financeExpenseDayWib(edit.recorded_at)).toBe('2026-12-09');
  const changes = parseFinanceExpenseChanges([previousDay, edit, deletion]);
  const selected = expenseChangesForWibDay(changes, '2026-12-09');
  expect(selected.map(row => row.id)).toEqual(['audit-delete', 'audit-edit']);
  expect(expenseChangesForWibDay(changes, '2026-12-08').map(row => row.id)).toEqual(['audit-prev-day']);
});

test('Deleted expense audit keeps its immutable before snapshot after source expense disappears', () => {
  const rows = parseFinanceExpenseChanges([deletion]);
  expect(rows[0]?.operation).toBe('DELETE');
  expect(rows[0]?.after_snapshot).toBeNull();
  expect(rows[0]?.before_snapshot.amount).toBe(73000);
  expect(rows[0]?.before_snapshot.note).toBe(original.note);
  expect(expenseChangesForWibDay(rows, '2026-12-09')).toHaveLength(1);
});

test('Edit preserves both old and new amount/category/note, independently of original daily expense list', () => {
  const rows = parseFinanceExpenseChanges([edit]);
  expect(rows[0]?.before_snapshot.amount).toBe(73000);
  expect(rows[0]?.after_snapshot?.amount).toBe(70000);
  expect(rows[0]?.before_snapshot.note).not.toBe(rows[0]?.after_snapshot?.note);
});

test('Financial audit errors fail closed, never claim an invalid response is complete', () => {
  expect(() => parseFinanceExpenseChanges(null)).toThrow();
  expect(() => parseFinanceExpenseChanges([{ ...edit, recorded_at: 'not-a-date' }])).toThrow();
  expect(() => parseFinanceExpenseChanges([{ ...deletion, after_snapshot: update }])).toThrow();
  expect(() => parseFinanceExpenseChanges([{ ...edit, before_snapshot: { ...original, amount: -1 } }])).toThrow();
  expect(() => expenseChangesForWibDay([], '2026-02-30')).toThrow();
  expect(FINANCE_EXPENSE_AUDIT_RPC_LIMIT).toBe(100);
});
