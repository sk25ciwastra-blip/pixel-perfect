// Contract-only verification for Owner's 30 Nov 2026 reservation UI revision.
// Run with node; never accesses Cloud or modifies booking/payment data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const form = readFileSync(new URL('../src/components/formulir-pemesanan.tsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/components/check-in-reference.css', import.meta.url), 'utf8');

assert.ok(form.includes('<section className="ci-pane"><h3><BedDouble />Rincian Menginap</h3>'));
assert.ok(form.includes('<section className="ci-pane ci-reservation-summary" aria-labelledby="judul-ringkasan-reservasi">'));
assert.ok(form.includes('<h3 id="judul-ringkasan-reservasi"><FileText />Ringkasan Reservasi</h3>'));
assert.ok(form.includes('quoteDayReady && selectedPrice > 0 ? rupiah(total)'));
assert.ok(form.includes('rupiah(Math.ceil(quoteMinimumDp))'));
assert.ok(form.includes('Reservasi masuk antrean hingga pembayaran diverifikasi.'));
assert.ok(styles.includes('.ci-pane h3 {'));
assert.ok(styles.includes('.ci-pane h3::after {'));
assert.ok(styles.includes('.ci-pane h3 svg {'));
assert.ok(styles.includes('.ci-reservation-amount {'));
assert.ok(styles.includes('color: var(--checkin-heading);'));
assert.ok(styles.includes('.ci-reservation-values {'));
assert.ok(!form.includes('text-[11px] font-bold uppercase tracking-[.12em] text-[#8c6a38]'), 'Remove incompatible old heading typography');
console.log('PASS: Reservation summary shares section title and navy-gold design while retaining quote calculations');
