// Owner-approved display-only Check-out fix. Never touch settlement or SQL here.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const popup = readFileSync('src/components/checkout-premium-popup.tsx', 'utf8');
const style = readFileSync('src/components/checkout-premium-popup.css', 'utf8');
const dashboard = readFileSync('src/routes/index.tsx', 'utf8');

assert.ok(!popup.includes('Total Tagihan'), 'Check-out must not present old price as an amount to charge again');
assert.ok(!popup.includes('Total Transaksi'), 'Check-out success must not show an ambiguous price');
assert.ok(!popup.includes('rupiah(checkout.amount)'), 'No room-invoice re-render in Check-out dialog');
assert.ok(popup.includes('Rincian pembayaran tetap tersedia di Detail Transaksi.'),
  'Cashier can still find real payment history from existing Detail Transaksi');
assert.ok(popup.includes('Tidak ada penagihan ulang pada proses Check-out.'),
  'Checkout success explicitly distinguishes close-out from new payment');
assert.ok(popup.includes('checkout.roomNumber') && popup.includes('checkout.guestName')
  && popup.includes('checkout.number') && popup.includes('checkout.startedAt'),
  'Identity and dates remain in original official Check-out confirmation');
assert.ok(popup.includes('Konfirmasi Check-out') && popup.includes('KonfirmasiCheckout'),
  'Confirm button and dialog stay functional');
assert.ok(popup.includes('CheckoutBerhasil') && popup.includes('<PopupBerhasil'),
  'Premium Check-in success template remains');
assert.ok(popup.includes('co-hk-notice') && popup.includes('Housekeeping'),
  'Room cleaning notice remains');
assert.ok(style.includes('.co-checkout-clarity') && style.includes('var(--premium-line)'),
  'New notice uses premium theme tokens');
assert.ok(dashboard.includes("check_out_transaction") &&
  dashboard.includes("check_out_training_transaction") &&
  dashboard.includes('checkoutDisabledReason(item, room)'),
  'Checkout server RPCs and original permissions/settlement guard left unchanged');
console.log('PASS: premium Check-out price clarity, no new charge, existing operations unchanged');
