import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { financeExpenseDayWib, financeExpenseDayLabel, financeExpensePeriodWib, financeShiftMonth } from '../src/lib/finance-expense-period';

const expense = readFileSync('src/components/riwayat-pengeluaran-keuangan.tsx','utf8');
const finance = readFileSync('src/routes/keuangan.tsx','utf8');
const css = readFileSync('src/components/keuangan.css','utf8');

test('Expense date stays exact WIB when UTC is already the next operational day', () => {
  expect(financeExpenseDayWib('2026-12-02T16:59:59.000Z')).toBe('2026-12-02');
  expect(financeExpenseDayWib('2026-12-02T17:00:00.000Z')).toBe('2026-12-03');
  expect(financeExpenseDayWib('2026-12-31T17:15:00.000Z')).toBe('2027-01-01');
  expect(financeExpenseDayLabel('2026-12-03')).toContain('3 Desember 2026');
  expect(financeShiftMonth('2026-01',-1)).toBe('2025-12');
});

test('One WIB day never straddles unintended UTC boundaries', () => {
  expect(financeExpensePeriodWib('2026-12','2026-12-03')).toEqual({
    startIso:'2026-12-02T17:00:00.000Z',
    endIso:'2026-12-03T17:00:00.000Z',
  });
  expect(() => financeExpensePeriodWib('2026-12','2026-11-30')).toThrow();
});

test('Expense page starts at today, not a month ledger', () => {
  expect(expense).toContain('const [day, setDay] = useState<string>(() => financeExpenseDayWib())');
  expect(expense).toContain('const month = day.slice(0,7)');
  expect(expense).toContain('financeExpensePeriodWib(month, day)');
  expect(expense).toContain('financeExpenseDayLabel(day)');
  expect(expense).toContain('transaksi pengeluaran');
});

test('Previous/next jumps to nearest actual recorded day across month/year without guessed dates', () => {
  expect(expense).toContain("'finance-expense-nearest-days-wib'");
  expect(expense).toContain(".lt('created_at', period.startIso)");
  expect(expense).toContain(".gte('created_at', period.endIso)");
  expect(expense).toContain(".order('created_at', {ascending:false}).limit(1)");
  expect(expense).toContain(".order('created_at', {ascending:true}).limit(1)");
  expect(expense).toContain('financeExpenseDayWib(before.data[0].created_at)');
  expect(expense).toContain('financeExpenseDayWib(after.data[0].created_at)');
  expect(expense).toContain('pilihTanggal(neighbor.data.sebelumnya)');
  expect(expense).toContain('pilihTanggal(neighbor.data.berikutnya)');
  expect(expense).toContain('Hari Ini');
});

test('ALL expenses for selected day are shown without 20-row paging or silent truncation', () => {
  expect(expense).toContain('const visible = filtered;');
  expect(expense).toContain('for (let offset = 0; offset < limit; offset += pageSize)');
  expect(expense).toContain("supabase.from('finance_expenses')");
  expect(expense).toContain(".gte('created_at', period.startIso)");
  expect(expense).toContain(".lt('created_at', period.endIso)");
  expect(expense).toContain("throw new Error('Riwayat harian melebihi batas keamanan");
  expect(expense).not.toContain('safePage * pageSize');
  expect(expense).not.toContain('totalPages');
  expect(expense).not.toContain('setPage(');
  expect(expense).toContain('transaksi pengeluaran');
  expect(expense).toContain('index + 1');
});

test('Daily banner uses proper official fonts, readable contrast and counts', () => {
  expect(expense).toContain('kf-expense-day-nav');
  expect(expense).toContain('font-serif text-lg');
  expect(expense).toContain('font-sans text-left text-sm');
  expect(expense).toContain('totalRows');
  expect(expense).toContain("'Total pengeluaran'");
  expect(expense).toContain("'Total sesuai filter'");
  expect(css).toContain('.kf-expense-day-nav');
  expect(css).toContain('background:linear-gradient(155deg,#fffaf2');
  expect(css).toContain('.kf-expense-warm-table tbody td');
  expect(css).toContain('font-size:14px');
});

test('Open Cash Session panel is ONLY on Finance Ringkasan after no OPEN session is confirmed', () => {
  expect(finance).toContain("tab === 'Ringkasan' && !isTraining && !sessions.loading && !sessions.error");
  expect(finance).toContain("!activeSession && selectedSession?.status !== 'OPEN' && !sessions.rows.some(session => session.status === 'OPEN')");
  expect(finance).toContain('data-panel="buka-sesi-ringkasan"');
  expect(finance).not.toContain('      {!activeSession && !isTraining && (');
  expect(finance).toContain("rpc('open_finance_cash_session'");
  expect(finance).toContain("tab === 'Pengeluaran' && <RiwayatPengeluaranKeuangan");
});

test('History is strictly read-only; filtering and navigation cannot change finance ledgers', () => {
  expect(expense).not.toContain(".insert(");
  expect(expense).not.toContain(".update(");
  expect(expense).not.toContain(".delete(");
  expect(expense).not.toContain("rpc('record_finance_expense'");
  expect(expense).toContain("enabled: !isTraining");
});
