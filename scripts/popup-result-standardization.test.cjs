const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = name => fs.readFileSync('src/components/'+name,'utf8');
const booking = read('check-in-berhasil.tsx');
const stay = read('stay-actions-dialog.tsx');
const guest = read('tambah-tamu-action.tsx');
const css = read('check-in-berhasil.css');
const header = read('popup-result-layout.tsx');
for (const source of [booking, stay, guest]) {
  assert.match(source, /<PopupResultHeader/);
  assert.match(source, /cib-proof-grid/);
  assert.match(source, /Unduh PDF A5/);
}
assert.match(header, /logoPopup.url/);
assert.match(booking, /if \(!downloaded \|\| !printPrepared\)/);
assert.match(booking, /if \(await openDigitalChat\(\)\) onClose\(\)/);
assert.match(booking, /Selesai & Buka WhatsApp/);
assert.match(booking, /Selesai tanpa WhatsApp/);
assert.doesNotMatch(booking, /PopoverContent|className="cib-print"><ReceiptTransactionButton/);
assert.match(stay, /<ReceiptPaymentsButton paymentIds=\{proofIds\} label="Cetak Struk 58 mm" oneReceipt\/>/);
assert.match(stay, /proofIds.length===saved.payment_ids.length/);
assert.match(guest, /confirmedCharge>0&&<div className="cib-proof-grid">/);
assert.match(guest, /Jangan ulangi pembayaran/);
assert.match(css, /\.cib-proof-grid > span \{ display:contents; \}/);
assert.match(css, /grid-column:1\/-1/);
assert.match(css, /max-width:360px/);
assert.match(read('action-result-dialog.tsx'), /cib-result-compact/);
console.log('PASS popup presentation, receipt grouping, WhatsApp guard and zero-charge source contracts (no live calls)');
