import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
const page = readFileSync('src/routes/index.tsx', 'utf8');
const css = readFileSync('src/components/dashboard-panel.css', 'utf8');
const start = page.indexOf('{/* Transaksi terbaru */}');
const end = page.indexOf('{/* Tiga modul analitik berjajar */}', start);
const block = page.slice(start, end);
test('activity table reuses Status Kamar panel and warm-white table design', () => {
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  expect(block).toContain('db-room-status-heading flex flex-wrap');
  expect(block).toContain('Aktivitas Terbaru');
  const roomHeading = page.slice(page.indexOf('<section className="panel-mewah db-panel-operasional db-room-status-panel'), start);
  expect(roomHeading).toContain('db-analytics-matched-subtitle text-xs text-muted-foreground');
  expect(block).toContain('db-analytics-matched-subtitle text-xs text-muted-foreground');
  expect(css).toContain('.db-panel-operasional .db-room-status-heading h2 + p.db-analytics-matched-subtitle');
  for (const rule of [
    'font-family: var(--font-sans, "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif);',
    'font-size: 0.75rem;',
    'line-height: 1rem;',
    'font-weight: 400;',
    'color: var(--muted-foreground);',
    'margin-top: 0;',
  ]) {
    expect(css.slice(css.indexOf('.db-panel-operasional .db-room-status-heading h2 + p.db-analytics-matched-subtitle'))).toContain(rule);
  }
  expect(page).toContain('{sub && <p className="text-xs text-muted-foreground">{sub}</p>}');
  expect(block).toContain('db-activity-table mx-4 mb-0');
  expect(block).toContain('rounded-lg tabel-krem shadow-lg');
  expect(block).toContain('db-activity-grid w-full min-w-0 table-fixed');
  expect(block).toContain('font-semibold pemisah-kolom');
  expect(css).toContain('.db-panel-operasional .db-activity-table .db-activity-grid tbody td:not(:last-child)');
  expect(css).toContain('border-right: 1px solid color-mix(in oklab, var(--premium-line) 80%, transparent);');
  expect(css).toContain('.db-activity-identity { text-align: center !important; }');
  expect(css).toMatch(/\.db-activity-name \{[^}]*text-transform: uppercase;/);
  expect(css).toContain('margin-inline: auto;');
  expect(css).toContain('padding-inline: 6px;');
  const headings = [...block.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map((match) => match[1]);
  expect(headings).toEqual(['Waktu', 'Detail Transaksi', 'ID Transaksi', 'Metode', 'Nominal']);
  expect(block).toContain('<colgroup><col /><col /><col /><col /><col /></colgroup>');
  expect(block).not.toContain('db-activity-flow');
  expect(block.indexOf('db-activity-time')).toBeLessThan(block.indexOf('db-activity-identity'));
  expect(block).toContain('className="sticky top-0 z-10"');
  expect(block).toContain('Informasi Aktivitas');
  expect(block).toContain('db-room-operational-note-icon');
  expect(block).toContain('db-room-operational-note-heading');
  expect(block).toContain('db-room-note-separator');
  expect(css).not.toContain('flex: 0 0 108px;');
  expect(css).not.toContain('height: 108px;');
  expect(block).not.toContain('Lihat semua');
  expect(block).toContain('Hijau = pemasukan');
  expect(block).toContain('Merah = pengeluaran.');
  expect(block).toContain('db-activity-legend-text');
  expect(block).not.toContain('db-activity-kind');
  expect(block).not.toContain('db-activity-methods');
  expect(block).toContain('metodeDitampilkan}</span>');
  expect(block).toContain('db-activity-payment-method');
  expect(block).toContain('db-activity-amount tabular-nums');
  expect(block).toContain('db-activity-subdetail');
  expect(block).toContain('t.sub');
  expect(block).toContain('t.lokasi');
  expect(block).not.toContain('<ArrowUpRight');
  expect(block).not.toContain('<ArrowDownLeft');
  expect(block).toContain('db-activity-time');
  expect(block).toContain('tanggalRingkasKamarWib(t.waktu)');
  expect(block).toContain('tanggalWaktuKamarWib(t.waktu)');
  expect(block).toContain('db-activity-time-date');
  expect(css).toContain('.db-activity-time-date {');
  expect(css).toContain('color: var(--premium-muted, #6b6254);');
  expect(block).toContain('db-room-trx-link db-activity-number');
  expect(css).toContain('Shared ID capsule: Status Kamar and Aktivitas Terbaru');
  expect(css).toContain('transform: translateY(-1px);');
  expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  expect(css).toContain('color: var(--premium-success);');
  expect(css).toContain('color: var(--premium-danger);');
  expect(css).toContain('font-size: clamp(11px, 1vw, 15px);');
  expect(css).toContain('font-variant-numeric: tabular-nums lining-nums;');
  expect(block).toContain('db-activity-detail-suffix');
  expect(page).toContain('guest.phone.replace(/\\D/g, "").slice(-4)');
  expect(page).toContain('join(" | ")');
  expect(css).toContain('border-radius: 999px;');
  expect(css).toContain('.db-activity-amount {');
  expect(css).toContain('background: var(--premium-paper)');
  expect(css).toContain('background: linear-gradient(180deg, var(--premium-highlight), var(--success-paper))');
  expect(css).toContain('.db-activity-grid colgroup > col:nth-child(1) { width: 12%; }');
  expect(css).toContain('.db-activity-grid colgroup > col:nth-child(2) { width: 26%; }');
  expect(css).toContain('.db-activity-grid colgroup > col:nth-child(3) { width: 25%; }');
  expect(css).toContain('.db-activity-grid colgroup > col:nth-child(4) { width: 13%; }');
  expect(css).toContain('.db-activity-grid colgroup > col:nth-child(5) { width: 24%; }');
  const idStyle = css.slice(css.indexOf('.db-panel-operasional .db-activity-table .db-activity-number {'), css.indexOf('.db-panel-operasional .db-activity-table button.db-activity-number:hover'));
  expect(idStyle).toContain('font-family: var(--font-sans');
  expect(idStyle).toContain('font-size: 11px;');
  expect(idStyle).toContain('font-weight: 700;');
  expect(idStyle).toContain('color: var(--premium-ink);');
  expect(block).not.toContain('font-mono');
  expect(css).toContain('table-layout: fixed;');
  expect(css).toContain('min-width: 0;');
  expect(css).toContain('.db-activity-grid thead tr { height: 56px; }');
  expect(css).toContain('text-transform: none;');
});
test('payments/expenses keep original data and each detail remains accessible', () => {
  expect(block).toContain('transaksiTerbaru.map((t)');
  expect(block).toContain('rupiah(t.nominal)');
  expect(block).toContain('jamWib(t.waktu)');
  expect(block).toContain('t.metode.map((metode) =>');
  expect(block).toContain('return kode === "qris" ? "QRIS"');
  expect(block).toContain('.join(" · ")');
  expect(block).toContain('t.catatan');
  expect(block).toContain('t.operator');
  expect(block).toContain('setDetailTransactionId(t.trxId)');
  expect(block).toContain('setDetailExpenseId(t.expenseId)');
  expect(block).toContain('onKeyDown={bisaBukaDetail ?');
  expect(page).toContain('record_finance_expense');
  expect(page).toContain('const transaksiTerbaru = useMemo');
});
