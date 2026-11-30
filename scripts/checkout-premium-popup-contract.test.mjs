// Static regression guard: checkout visuals must not bypass server/role safeguards.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dashboard = readFileSync(new URL('../src/routes/index.tsx', import.meta.url), 'utf8');
const popup = readFileSync(new URL('../src/components/checkout-premium-popup.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/components/checkout-premium-popup.css', import.meta.url), 'utf8');
const start = dashboard.indexOf('async function checkOut(itemId: string, confirmed = false)');
const end = dashboard.indexOf('const jumlahTerisi', start);
assert.ok(start >= 0 && end > start);
const checkout = dashboard.slice(start, end);
assert.ok(checkout.includes('checkoutDisabledReason(item, room)'), 'Role/finance guard must remain');
assert.ok(checkout.includes('if (!confirmed)'), 'Show confirmation before RPC');
assert.ok(checkout.includes('setCheckoutPending(checkout)'), 'Open premium confirmation');
assert.ok(checkout.includes('checkoutPending?.id !== item.id'), 'Confirmation must match transaction id');
assert.ok(checkout.includes('setCheckingOutId(item.id)'), 'Guard duplicate taps');
assert.ok(checkout.includes('check_out_training_transaction'), 'Training checkout RPC must remain');
assert.ok(checkout.includes('check_out_transaction'), 'Normal checkout RPC must remain');
assert.ok(checkout.includes('if (error)'), 'Backend errors must be handled');
assert.ok(checkout.indexOf('setCheckoutSuccess') > checkout.indexOf('if (error)'), 'Success shown only after RPC result');
assert.ok(!checkout.includes('window.confirm('), 'Native confirmation should be replaced');
assert.ok(dashboard.includes('<KonfirmasiCheckout'), 'Confirmation popup wired');
assert.ok(dashboard.includes('<CheckoutBerhasil'), 'Success popup wired');
assert.ok(popup.includes('<PopupBerhasil'), 'Reuse check-in success design');
assert.ok(popup.includes('Kamar telah dialihkan ke proses Housekeeping'), 'Communicate actual next step');
assert.ok(css.includes('.co-popup') && css.includes('.co-actions'), '3D premium styling loaded');
console.log('PASS: Premium checkout popup preserves role guards, RPC, and post-success reveal');
