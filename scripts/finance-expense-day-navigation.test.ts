import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { financeExpenseDayWib, financeExpenseDayLabel, financeExpensePeriodWib, financeShiftMonth, financeShiftExpenseDay, financeExpenseDayForMonth } from '../src/lib/finance-expense-period';

const expense = readFileSync('src/components/riwayat-pengeluaran-keuangan.tsx','utf8');
const finance = readFileSync('src/routes/keuangan.tsx','utf8');
const css = readFileSync('src/components/keuangan.css','utf8');
const skin = readFileSync('src/components/keuangan-tim-akses.css','utf8');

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
  expect(expense).toContain('transaksi{hasFilter');
});

test('Sebelumnya and Berikutnya move by one consecutive WIB calendar day, including empty days', () => {
  expect(financeShiftExpenseDay('2026-12-02', -1)).toBe('2026-12-01');
  expect(financeShiftExpenseDay('2026-12-02', 1)).toBe('2026-12-03');
  expect(financeShiftExpenseDay('2026-01-01', -1)).toBe('2025-12-31');
  expect(financeShiftExpenseDay('2026-03-01', -1)).toBe('2026-02-28');
  expect(financeShiftExpenseDay('2028-03-01', -1)).toBe('2028-02-29');
  expect(expense).not.toContain('finance-expense-nearest-days-wib');
  expect(expense).toContain('pilihTanggal(previousDay)');
  expect(expense).toContain('pilihTanggal(nextDay)');
  expect(expense).toContain("day < today ? financeShiftExpenseDay(day, 1) : null");
  expect(expense).toContain('disabled={!nextDay}');
  expect(expense).toContain('disabled={day === today}');
});
test('Month navigation preserves date where possible and clamps nonexisting/future days', () => {
  expect(financeExpenseDayForMonth('2026-03-31', '2026-02', '2026-12-03')).toBe('2026-02-28');
  expect(financeExpenseDayForMonth('2028-03-31', '2028-02', '2028-12-03')).toBe('2028-02-29');
  expect(financeExpenseDayForMonth('2026-11-30', '2026-12', '2026-12-03')).toBe('2026-12-03');
  expect(financeExpenseDayForMonth('2026-12-02', '2026-11', '2026-12-03')).toBe('2026-11-02');
  expect(expense).toContain('financeExpenseDayForMonth(day, value, today)');
  expect(expense).toContain('max={today}');
  expect(expense).toContain('min="2020-01-01"');
  expect(expense).toContain('max={today.slice(0, 7)}');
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
  expect(expense).toContain('transaksi{hasFilter');
  expect(expense).toContain('index + 1');
});

test('Daily banner only shows count; financial total is in Nominal footer', () => {
  expect(expense).toContain('kf-expense-day-nav');
  expect(expense).toContain('font-sans text-lg');
  expect(expense).toContain('font-sans text-left text-sm');
  expect(expense).toContain('totalRows');
  expect(expense).toContain("'Total pengeluaran'");
  expect(expense).toContain("'Total sesuai filter'");
  const banner=expense.slice(expense.indexOf('<section className="kf-expense-day-nav'), expense.indexOf('{isTraining && <p role="alert"'));
  expect(banner).not.toContain('rupiah(sum)');
  const footer=expense.slice(expense.indexOf('<tfoot className="kf-expense-ledger-footer">'));
  expect(footer).toContain('kf-expense-ledger-total');
  expect(footer).toContain('rupiah(sum)');
  expect(css).toContain('.kf-expense-day-nav');
  expect(skin).toContain('.kf-halaman .kf-expense-filters');
  expect(skin).toContain('.kf-halaman .kf-expense-day-nav h3');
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


test('Search/filter immediately updates list and summary, without a manual reload button', () => {
  expect(expense).not.toContain('Muat Ulang');
  expect(expense).not.toContain('neighbor.refetch()');
  expect(expense).toContain('refetchInterval: 30_000');
  expect(expense).toContain('refetchOnWindowFocus: true');
  expect(expense).toContain('const hasFilter = Boolean(search.trim() || method || category)');
  expect(expense).toContain('const visible = filtered');
  expect(expense).toContain('filtered.length');
  expect(expense).toContain('Total sesuai filter');
  expect(expense).toContain('setSearch(e.target.value)');
  expect(expense).toContain('setCategory(e.target.value)');
  expect(expense).toContain('setMethod(e.target.value)');
  expect(expense).not.toContain("setCategory(''); setMethod(''); setSearch('');");
  expect(expense).toContain('Belum ada riwayat pengeluaran pada');
  expect(expense).toContain("error ? '—' : isPending ? 'Memuat…'");
});

test('History is strictly read-only; filtering and navigation cannot change finance ledgers', () => {
  expect(expense).not.toContain(".insert(");
  expect(expense).not.toContain(".update(");
  expect(expense).not.toContain(".delete(");
  expect(expense).not.toContain("rpc('record_finance_expense'");
  expect(expense).toContain("enabled: !isTraining");
});
