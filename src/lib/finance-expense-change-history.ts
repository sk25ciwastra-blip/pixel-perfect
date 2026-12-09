import { financeExpenseDayWib, financeExpensePeriodWib } from './finance-expense-period';

export type ExpenseAuditSnapshot = {
  amount: number;
  category: string;
  method: string;
  note: string;
  created_at?: string;
};

export type ExpenseAuditChange = {
  id: string;
  expense_id: string;
  expense_number: string;
  operation: 'EDIT' | 'DELETE';
  reason: string;
  actor_id: string;
  recorded_at: string;
  before_snapshot: ExpenseAuditSnapshot;
  after_snapshot: ExpenseAuditSnapshot | null;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function isExpenseSnapshot(value: unknown): value is ExpenseAuditSnapshot {
  return isObject(value) && Number.isSafeInteger(Number(value['amount']))
    && Number(value['amount']) > 0
    && typeof value['category'] === 'string'
    && typeof value['method'] === 'string'
    && typeof value['note'] === 'string';
}

/** The existing authorized RPC returns the 100 most recent visible corrections.
 * Never claim that an invalid/partial response is a complete financial audit.
 */
export function parseFinanceExpenseChanges(data: unknown): ExpenseAuditChange[] {
  if (!Array.isArray(data)) throw Error('Riwayat koreksi pengeluaran tidak valid.');
  return data.map((value: unknown) => {
    if (!isObject(value) || typeof value['id'] !== 'string'
      || typeof value['expense_id'] !== 'string'
      || typeof value['expense_number'] !== 'string'
      || typeof value['actor_id'] !== 'string'
      || typeof value['reason'] !== 'string'
      || typeof value['recorded_at'] !== 'string'
      || !Number.isFinite(Date.parse(value['recorded_at']))
      || (value['operation'] !== 'EDIT' && value['operation'] !== 'DELETE')
      || !isExpenseSnapshot(value['before_snapshot'])
      || (value['operation'] === 'EDIT' && !isExpenseSnapshot(value['after_snapshot']))
      || (value['operation'] === 'DELETE' && value['after_snapshot'] !== null)) {
      throw Error('Ada entri audit tidak valid. Riwayat perubahan tidak dapat dipastikan.');
    }
    return value as ExpenseAuditChange;
  });
}

/** Use the CHANGE timestamp in WIB; a deleted expense remains visible even
 * when the original row has been removed from finance_expenses.
 */
export function expenseChangesForWibDay(events: readonly ExpenseAuditChange[], day: string): ExpenseAuditChange[] {
  financeExpensePeriodWib(day.slice(0, 7), day);
  return events.filter(event => financeExpenseDayWib(event.recorded_at) === day)
    .sort((a, b) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime()
      || b.id.localeCompare(a.id));
}

export const FINANCE_EXPENSE_AUDIT_RPC_LIMIT = 100;
