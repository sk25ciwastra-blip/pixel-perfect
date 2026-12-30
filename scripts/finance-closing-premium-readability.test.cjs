const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file),'utf8');
const page = read('src/routes/keuangan.tsx');
const styles = read('src/components/keuangan-sesi-setoran-layout.css');
const main = page.slice(page.indexOf('<div className="kf-auto-closing mt-4"'),page.indexOf('{closingInlineError',page.indexOf('<div className="kf-auto-closing mt-4"')));
const archive = page.slice(page.indexOf('<AlertDialog open={Boolean(closingDetailSession)}'), page.indexOf('</AlertDialog>',page.indexOf('<AlertDialog open={Boolean(closingDetailSession)}'))+14);

test('Closing preview retains every original server-backed figure and conditional refund',()=>{
  assert.match(page,/rpc\('finance_auto_closing_preview'/);
  assert.match(page,/parseClosingAutoPreview/);
  assert.match(main,/data-closing-auto-readonly/);
  for (const field of ['total_gross','commission_due','refunds_total','owner_net','transfer','qris','cash',
    'expenses_cash_noncommission','refunds_cash','opening_cash','wajib_setor_cash','deficit','commission_reserved','commission_paid_cash',
    'payment_counts.total','payment_counts.cash','payment_counts.qris','payment_counts.transfer','expense_cash_count']) {
    assert.ok(main.includes('autoClosing.data.'+field), 'Missing finance figure: '+field);
  }
  assert.match(main,/autoClosing\.data\.cash - autoClosing\.data\.commission_due/);
  assert.match(main,/Nominal <strong>Wajib Setor Cash<\/strong> dihitung otomatis dan wajib diajukan seluruhnya/);
  assert.match(page,/onClick=\{\(\) => void closeSession\(\)\}/);
  assert.match(page,/Finalkan Closing Otomatis/);
  assert.match(page,/void confirmCloseSession\(\)/);
  assert.match(page,/void finalizeAllocatedClosing\(\)/);
});

test('User-approved hierarchy has grouped summaries and prominent final cash',()=>{
  assert.match(main,/kf-auto-closing-group" aria-labelledby="closing-group-summary"/);
  assert.match(main,/id="closing-group-methods">Metode Pembayaran/);
  assert.match(main,/id="closing-group-adjustments">Penyesuaian Cash/);
  assert.match(main,/className="kf-auto-closing-row kf-auto-closing-total"/);
  assert.match(main,/kf-auto-closing-notes/);
  assert.match(main,/Saldo awal, bukan penerimaan atau omzet baru/);
  assert.match(main,/Setoran baru diterima setelah Owner memastikan uang atau bukti transfer benar-benar diterima/);
});

test('FINAL archive remains snapshot-only and commissioned/accepted deposit data unchanged',()=>{
  assert.match(archive,/kf-closing-history-dialog/);
  assert.match(archive,/<HeaderDetail title="Detail Closing" nomor=\{closingDetailSession \? closingNumber\(closingDetailSession.id\)/);
  assert.match(archive,/<AlertDialogTitle className="sr-only">Detail Closing<\/AlertDialogTitle>/);
  assert.match(archive,/kf-closing-history-detail-status/);
  assert.match(archive,/kf-closing-history-ledger/);
  assert.match(archive,/kf-closing-history-highlight/);
  for(const title of ['Cash Diharapkan','Komisi Resmi','Komisi Dibayar Cash (Tercatat)',
    'Sisa Komisi','Wajib Setor Cash Sistem','Alokasi Setoran Cash/Transfer','Setoran Diterima Owner','Selisih Cash']) {
    assert.ok(archive.includes(title),title);
  }
  assert.ok(archive.includes("closingDetailAutomatic?'Tidak dihitung dalam Closing otomatis'"));
  assert.match(archive,/closingDetailAccepted===null\?'Belum terverifikasi':rupiah\(closingDetailAccepted\)/);
  assert.match(archive,/commissionHistory\.data\?\.\[closingDetailSession\.id\]\?\.error/);
  assert.match(archive,/setClosingDetailSessionId\(null\)/);
  assert.match(page,/row\.status === 'DITERIMA'/);
});

test('Closing contrast and mobile layout are scoped; do not hide actions',()=>{
  assert.match(styles,/\.kf-halaman \.kf-auto-closing-sheet/);
  assert.match(styles,/\.kf-closing-history-dialog \.kf-closing-history-ledger/);
  assert.match(styles,/@media\(max-width:740px\)/);
  assert.match(styles,/@media\(max-width:390px\)/);
  assert.match(styles,/prefers-reduced-motion:reduce/);
  const scoped = styles.slice(styles.indexOf('Closing presentation v22'));
  assert.doesNotMatch(scoped,/display:\s*none|pointer-events:\s*none/);
});
