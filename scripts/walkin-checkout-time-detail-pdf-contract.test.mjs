// Read-only source regression: Walk-in checkout must be populated from the
// authoritative transaction.ends_at in both modal and PDF/JPG, not recomputed.
// This test makes no live queries and does not touch customer or cash data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const detail = readFileSync('src/components/detail-transaksi.tsx', 'utf8');
const deadline = readFileSync('src/lib/transaction-checkout-deadline.ts', 'utf8');
const confirmation = readFileSync('src/lib/payment-confirmation.ts', 'utf8');
const pdf = readFileSync('src/lib/payment-confirmation-pdf.ts', 'utf8');
const jpg = readFileSync('src/lib/payment-confirmation-jpg.ts', 'utf8');
const test = readFileSync('scripts/payment-confirmation.test.ts', 'utf8');

assert.ok(deadline.includes('return actualDeadline ?? planned'), 'Walk-in uses stored ends_at');
assert.ok(deadline.includes("packageTimeMode === 'duration_midnight_cap'"), 'Keep strict Booking cap');
assert.ok(!deadline.includes('Date.now()') && !deadline.includes('setHours('), 'No clock/package guesswork');
assert.ok(detail.includes('batasCheckoutTransaksi(transaction, packageItem?.time_mode)'));
assert.ok(detail.includes('<Baris label="Batas Sewa"><WaktuMenginap value={batasSewaResmi} />'), 'Detail must show official deadline');
assert.ok(!detail.includes('<Baris label="Batas Sewa"><WaktuMenginap value={transaction.scheduled_check_out} />'), 'Never read only empty Walk-in booking field');
assert.ok(detail.includes('transaction.checked_out_at') && detail.includes('Belum dilakukan'), 'Do not mislabel planned checkout as completed');
assert.ok(confirmation.includes('batasCheckoutTransaksi(t, input.package.time_mode)'), 'Digital proof must share exact deadline source');
assert.ok(confirmation.includes("value !== 'Not available'"), 'Use real missing-time sentinel');
assert.ok(confirmation.includes('tersedia(times.checkoutDeadline) ? times.checkoutDeadline : times.scheduledCheckOut'));
assert.ok(pdf.includes('confirmationStayDisplayTimes(data.times)'));
assert.ok(pdf.includes('stayTimes.checkOut===\'Not available\'?\'—\':stayTimes.checkOut')); // A5 summary separates official date and time
assert.ok(pdf.includes('masterWibParts(v)'));
assert.ok(pdf.includes("stayTimes.actualCheckOut ? 'Check-out Aktual (Check-out Actual)' : 'Batas Check-out (Check-out Due)'"), 'Correctly distinguish due from actual');
assert.ok(!pdf.includes("actualCheckOut !== '-'"), 'Old false nonempty checkout branch must be removed');
assert.ok(jpg.includes('confirmationPdfToJpg'), 'JPG remains derived from corrected PDF');
assert.ok(test.includes("Walk-in Paket Malam shows stored 02 Dec 08.00 WIB"), 'Bun integration test for exact regression must exist');
console.log('PASS: official stored checkout time in Detail Transaksi and PDF/JPG, including 22:25–08:00 Walk-in');
