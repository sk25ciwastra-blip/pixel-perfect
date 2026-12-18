const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file),'utf8');
const page = read('src/routes/transaksi.tsx');
const css = read('src/components/transaksi-warm.css');
const list = page.slice(page.indexOf('{showDetails && <div className="mt-4 space-y-4">'),page.indexOf('{pages > 1 && <footer'));
const headers=['Tipe Kamar','No. Kamar','Nama Tamu','ID Transaksi','Check-in','Check-out','Pembayaran','Nominal','Status','Aksi'];

test('Transaction list uses Status Kamar-style semantic table instead of slip cards',()=>{
  assert.match(list,/<div className="tx-table-scroll" role="region" tabIndex=\{0\}/);
  assert.match(list,/<table className="tx-table">/);
  assert.match(list,/<colgroup>/);
  assert.match(list,/<thead><tr>/);
  for(const header of headers) assert.ok(list.includes('<th scope="col">'+header+'</th>'),header);
  assert.equal((list.match(/<th scope="col">/g)||[]).length,10);
  assert.match(list,/<tbody>/);
  assert.match(list,/rows\.map\(tr =>/);
  assert.match(list,/key=\{tr\.id\}/);
  assert.doesNotMatch(list,/className="tx-item/);
  assert.doesNotMatch(list,/<ul className="space-y-2">/);
});

test('Tim & Akses typography/colors match Dashboard table and mobile remains readable',()=>{
  assert.match(page,/className="tx-warm tx-table-page"/);
  assert.match(css,/\.tx-table-page \.tx-table \{/);
  assert.match(css,/font-family: var\(--font-sans/);
  assert.match(css,/background: linear-gradient\(180deg, var\(--premium-highlight\), var\(--success-paper\)\)/);
  assert.match(css,/\.tx-table thead th \{[\s\S]*?font-size: 12px;[\s\S]*?font-weight: 800;/);
  assert.match(css,/\.tx-table tbody td \{[\s\S]*?font-size: 13px;[\s\S]*?font-weight: 600;/);
  assert.match(css,/min-width: 1220px/);
  assert.match(css,/overflow-x: auto/);
  assert.match(css,/@media\(max-width:700px\)/);
  assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
});

test('Payment, Booking and historical statuses are preserved rather than modified',()=>{
  assert.match(page,/select\('transaction_id,method,amount'\)/);
  assert.match(page,/summarizeTransactionPayments\(payments\)/);
  assert.match(page,/totalVisibleTransactionPayments\(pageIds, metodePembayaran.data\)/);
  assert.match(list,/\{metode\(tr\.id\)\}/);
  assert.match(list,/data-status=\{tr\.status\}/);
  for(const status of ['booking','check_in','check_out','cancelled'])assert.match(page,new RegExp(status));
  assert.match(list,/tr\.started_at \?\? tr\.scheduled_check_in/);
  assert.match(list,/tr\.checked_out_at \?\? tr\.scheduled_check_out/);
  assert.match(list,/!tr\.started_at && waktuMasuk \? ' · Jadwal' : ''/);
  assert.match(list,/className="tx-amount tabular-nums"[^>]*>\{nominalPembayaran\(tr\.id\)\}/);
  assert.match(page,/const nominalPembayaran = \(id: string\) => metodePembayaran.isSuccess\s*\? rupiah\(transactionPaymentTotal\(id, metodePembayaran.data\)\)\s*:\s*metodePembayaran.isError \? '—' : 'Memuat…'/);
  assert.doesNotMatch(list,/className="tx-amount[^"]*"[^>]*>[^<]*price_snapshot/);
  assert.doesNotMatch(page,/\.update\(|\.delete\(|\.insert\(/);
});

test('All operational actions and daily navigation remain accessible',()=>{
  assert.match(list,/onClick=\{\(\) => setDetail\(tr\.id\)\}/);
  assert.match(list,/bolehHubungiTamu\(posisiKode, tr\.guests\?\.phone\)/);
  assert.match(list,/openWhatsApp\(tr\.guests\.phone, contextualTransactionDraft\(tr,/);
  assert.match(list,/TombolHapusDemo kind="transaction"/);
  assert.match(list,/TombolHapusDemo kind="archive"/);
  assert.match(list,/onDeleted=\{\(\) => refreshSetelahHapus\(tr\.id\)\}/);
  assert.match(page,/tanggalSebelumnya && pilihTanggal\(tanggalSebelumnya\)/);
  assert.match(page,/tanggalBerikutnya && pilihTanggal\(tanggalBerikutnya\)/);
  assert.match(page,/pilihTanggal\(hariIni\)/);
  assert.match(page,/tanggalBulan\.data\.map\(day =>/);
  assert.match(page,/paginasi\(true\)/);
  assert.match(page,/search: prev =>/);
});


test('Transaction ID remains an accessible capsule without hover underline',()=>{
  assert.match(page,/className="tx-trx-link"/);
  const linkStart=css.indexOf('\/\* Keep the clickable gold capsule');
  const linkStyles=css.slice(linkStart,css.indexOf('.tx-table-page .tx-time {',linkStart));
  assert.match(linkStyles,/\.tx-table-page \.tx-trx-link:hover/);
  assert.match(linkStyles,/\.tx-table-page \.tx-trx-link:focus-visible/);
  assert.match(linkStyles,/text-decoration: none;/);
  assert.doesNotMatch(linkStyles,/text-decoration: underline/);
  assert.match(css,/\.tx-table-page \.tx-trx-link:focus-visible \{ outline: 2px solid var\(--gold-krem\);/);
});

test('Action buttons have explicit roles and four distinct accessible palettes',()=>{
  assert.match(page,/className="tx-action-detail" title="Lihat detail transaksi"/);
  assert.match(page,/className="tx-action-whatsapp" title="Hubungi tamu via WhatsApp"/);
  for (const selector of [
    'button.tx-action-detail', 'button.tx-action-whatsapp',
    'button[data-owner-delete]', 'button[title="Arsip DEMO"]'
  ]) {
    assert.ok(css.includes(selector), 'Missing distinct action colors: '+selector);
  }
  const palette=css.slice(css.indexOf('\/\* Transaction action palette'));
  assert.doesNotMatch(palette,/nth-child/);
  assert.match(palette,/button:disabled/);
  assert.match(palette,/button\.tx-action-detail:focus-visible/);
  assert.match(palette,/button\.tx-action-whatsapp:focus-visible/);
  assert.match(palette,/button\[data-owner-delete\]:focus-visible/);
  assert.match(palette,/button\[title="Arsip DEMO"\]:focus-visible/);
  assert.match(page,/TombolHapusDemo kind="transaction"/);
  assert.match(page,/TombolHapusDemo kind="archive"/);
});

test('Booking status becomes SELESAI only when backend status is check_out',()=>{
  assert.match(page,/const labels = \{ booking: 'BOOKING', check_in: 'CHECK-IN', check_out: 'SELESAI', cancelled: 'DIBATALKAN' \}/);
  assert.match(page,/className="tx-status-pill" data-status=\{tr\.status\}/);
  assert.match(page,/labels\[tr\.status\]/);
  assert.doesNotMatch(page,/status:\s*['"]check_out['"]/);
});

test('Method labels and total footer are payment-ledger based and page-scoped',()=>{
  assert.match(page,/metodePembayaran\.data\[id\]\?\.label/);
  assert.match(page,/className="tx-payment-method"/);
  assert.match(css,/\.tx-table-page \.tx-payment-method \{[\s\S]*?font-weight: 800;[\s\S]*?text-transform: uppercase;/);
  assert.match(page,/tx-payments-summary tx-panel mt-3/);
  assert.match(page,/Untuk \{data.rows.length\} transaksi yang ditampilkan/);
  for(const key of ['cash','qris','transfer','total'])
    assert.match(page,new RegExp('rupiah\\(totalPembayaranTampil\\.'+key+'\\)'));
  assert.match(page,/totalPembayaranTampil.transfer > 0/);
  assert.match(page,/Bukan total kas berdasarkan tanggal atau sesi pembayaran/);
  assert.match(page,/metodePembayaran.isError/);
  assert.match(page,/void metodePembayaran.refetch\(\)/);
  assert.match(page,/table: 'payments' \}, \(\) => \{\s*void queryClient.invalidateQueries\(\{ queryKey: \['metode-transaksi-daftar'\] \}\)/);
  assert.match(page,/refetchOnWindowFocus: 'always'/);
  assert.match(page,/refetchOnReconnect: 'always'/);
});
