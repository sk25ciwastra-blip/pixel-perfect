import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { splitExpenseNote, expenseCashSessionEmployee } from '../src/lib/finance-expense-display';

test('Expense note is split for display without changing the stored text', () => {
  const original = 'Abang — Teh kotak dan jajan';
  expect(splitExpenseNote(original)).toEqual({
    keperluan: 'Abang', catatan: 'Teh kotak dan jajan',
  });
  expect(original).toBe('Abang — Teh kotak dan jajan');
  expect(splitExpenseNote('Homestay — Beras 2kg')).toEqual({
    keperluan:'Homestay',catatan:'Beras 2kg',
  });
});

test('Legacy notes without a proper separator remain visible, never invented', () => {
  expect(splitExpenseNote('  ')).toEqual({keperluan:'—',catatan:'—'});
  expect(splitExpenseNote('Beli sabun')).toEqual({keperluan:'Beli sabun',catatan:'—'});
  expect(splitExpenseNote('Abang — Teh — tambahan')).toEqual({
    keperluan:'Abang',catatan:'Teh — tambahan',
  });
  expect(splitExpenseNote('Abang — ')).toEqual({keperluan:'Abang —',catatan:'—'});
});

test('Sesi Kas shows person who opened that cash session, not an arbitrary recorder or date', () => {
  const sessions = [{id:'cash-1',opened_by:'user-angga'}];
  const employees = [{user_id:'user-angga',name:'Angga Aldiansyah'},
    {user_id:'user-else',name:'Operator Lain'}];
  expect(expenseCashSessionEmployee('cash-1',sessions,employees)).toBe('Angga Aldiansyah');
  expect(expenseCashSessionEmployee('unknown',sessions,employees)).toBe('Tidak tersedia');
  expect(expenseCashSessionEmployee('cash-1',sessions,[])).toBe('Tidak tersedia');
});

test('Expense history has exact requested table headers and no Method column', () => {
  const src=readFileSync('src/components/riwayat-pengeluaran-keuangan.tsx','utf8');
  const table=src.slice(src.indexOf('<table className='),src.indexOf('</table>')+8);
  const thead=table.slice(table.indexOf('<thead'),table.indexOf('</thead>'));
  const tbody=table.slice(table.indexOf('<tbody'),table.indexOf('</tbody>'));
  expect(thead).toContain('>Waktu</th>');
  expect(thead).toContain('>ID Pengeluaran</th>');
  expect(thead).toContain('>Keperluan</th>');
  expect(thead).toContain('>Catatan</th>');
  expect(thead).toContain('>Sesi Kas</th>');
  expect(thead).not.toContain('>Metode</th>');
  expect(thead).not.toContain('>No. Pengeluaran</th>');
  expect(thead).not.toContain('Waktu (WIB)');
  expect(tbody).toContain("})} WIB</td>");
  expect(tbody).toContain('splitExpenseNote(row.note).keperluan');
  expect(tbody).toContain('splitExpenseNote(row.note).catatan');
  expect(tbody).toContain('sessionEmployee(row.session_id)');
  expect(tbody).not.toContain('{row.method}</td>');
  expect(tbody).not.toContain('sessionDate(row.session_id)');
  expect(src).not.toContain('Saldo dan transaksi asli tidak diubah.');
  expect(src).not.toContain('detail ini tidak mengubah kas.');
  expect(src).toContain('colSpan={9}');
});

test('Keperluan is dark, readable, and uses existing official font tokens', () => {
  const css=readFileSync('src/components/keuangan.css','utf8');
  const src=readFileSync('src/components/riwayat-pengeluaran-keuangan.tsx','utf8');
  expect(css).toContain('.kf-expense-warm-table .kf-expense-purpose');
  expect(css).toContain('color:#17130d!important');
  expect(css).toContain('.kf-expense-warm-table .kf-expense-note');
  expect(src).toContain('font-sans text-left text-sm');
});

test('Changes stay display-only and preserve the prior day navigation and detail', () => {
  const src=readFileSync('src/components/riwayat-pengeluaran-keuangan.tsx','utf8');
  expect(src).toContain('financeExpenseDayWib');
  expect(src).toContain('pilihTanggal(neighbor.data.sebelumnya)');
  expect(src).toContain('pilihTanggal(neighbor.data.berikutnya)');
  expect(src).toContain('Detail Pengeluaran');
  expect(src).not.toContain('.insert(');
  expect(src).not.toContain('.update(');
  expect(src).not.toContain('.delete(');
});
