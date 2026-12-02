import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';

const page = readFileSync('src/routes/daftar-pengeluaran.tsx', 'utf8');
const ledger = readFileSync('src/components/riwayat-pengeluaran-keuangan.tsx', 'utf8');
const css = readFileSync('src/components/keuangan.css', 'utf8');

test('Owner sees Edit and Hapus per option, without a one-click destructive request', () => {
  expect(page).toContain("posisiKode !== 'owner'");
  expect(page).toContain("useTable('finance_expense_options', posisiKode === 'owner')");
  expect(page).toContain("aria-label={'Edit '+item.name}");
  expect(page).toContain("aria-label={'Hapus '+item.name}");
  expect(page).toContain("openDialog('edit', item)");
  expect(page).toContain("openDialog('delete', item)");
  expect(page).not.toContain("onClick={() => void hapus(o.id)}");
});

test('An explicit controlled premium confirmation is required before DELETE', () => {
  expect(page).toContain("<AlertDialog open={dialog !== null}");
  expect(page).toContain("data-expense-option-dialog");
  expect(page).toContain("Konfirmasi Hapus");
  expect(page).toContain("Apakah Anda yakin ingin menghapus pilihan ini?");
  expect(page).toContain("Ya, Hapus Pilihan");
  expect(page).toContain("onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}");
  const deleteCall = page.indexOf("tabel().delete().eq('id', current.item.id).eq('kind', kind).select('id')");
  expect(deleteCall).toBeGreaterThan(-1);
  expect(page.indexOf("async function simpanDialog()")).toBeLessThan(deleteCall);
});

test('Edit validates a nonblank unique name and writes only the matched Owner option', () => {
  expect(page).toContain("name.length < 1 || name.length > 60");
  expect(page).toContain("duplicate(name, current.item.id)");
  expect(page).toContain("name === current.item.name.trim()");
  expect(page).toContain("rpc('rename_finance_expense_option'");
  expect(page).toContain('_kind: kind, _new_name: name');
  expect(page).toContain("Simpan Perubahan");
  expect(page).not.toContain(".update({ kind");
});

test('Success feedback is after a verified server write and supports Edit, Delete and Add', () => {
  expect(page).toContain("if (!Array.isArray(data) || data.length !== 1)");
  expect(page).toContain("await finishSuccess('edit', name)");
  expect(page).toContain("await finishSuccess('delete', current.item.name)");
  expect(page).toContain("await finishSuccess('add', name)");
  expect(page).toContain("mode: 'success'");
  expect(page).toContain("Pilihan berhasil dihapus");
  expect(page).toContain("Perubahan berhasil disimpan");
  expect(page).toContain("Pilihan berhasil ditambahkan");
  expect(page).toContain("Selesai");
});

test('UI resists accidental double submission and cannot close during a pending write', () => {
  expect(page).toContain("const actionInFlight = useRef(false)");
  expect(page).toContain("if (actionInFlight.current) return;");
  expect(page).toContain("actionInFlight.current = true");
  expect(page).toContain("actionInFlight.current = false");
  expect(page).toContain("if (actionInFlight.current) return;");
  expect(page).toContain("onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}");
  expect(page).toContain("disabled={busy} onClick={closeDialog}");
});

test('No finance transaction or historical expense rows may be modified through these settings actions', () => {
  expect(page).toContain(".from('finance_expense_options')");
  expect(page).not.toContain("from('finance_expenses')");
  expect(page).not.toContain("from('finance_cash_sessions')");
  expect(page).not.toContain("record_finance_expense");
});

test('Expense ledger header is ink-dark, bold, and clearly contrasted against warm gold', () => {
  expect(ledger).toContain('kf-expense-ledger-head');
  expect(ledger).toContain('kf-expense-ledger-id');
  expect(ledger).toContain('kf-expense-ledger-session');
  expect(ledger).toContain('kf-expense-ledger-amount');
  expect(css).toContain('.kf-expense-warm-table .kf-expense-ledger-head th');
  expect(css).toContain('color:#30210f!important');
  expect(css).toContain('font-size:13px!important');
  expect(css).toContain('font-weight:800!important');
  expect(css).toContain('background:linear-gradient(180deg,#edd9ae');
});

test('Expense body font hierarchy is consistent with official fonts and readable', () => {
  expect(ledger).toContain('font-sans text-left text-sm');
  expect(css).toContain('.kf-expense-warm-table .kf-expense-ledger-id');
  expect(css).toContain('.kf-expense-warm-table .kf-expense-ledger-time');
  expect(css).toContain('.kf-expense-warm-table .kf-expense-ledger-kind');
  expect(css).toContain('.kf-expense-warm-table .kf-expense-ledger-amount');
  expect(css).toContain('color:#1c1710!important');
  expect(css).toContain('font-weight:750');
});
