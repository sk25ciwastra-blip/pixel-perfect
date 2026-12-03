// Baturaden 25 Homestay — source-level closing presentation guard, no Cloud writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const finance = fs.readFileSync('src/routes/keuangan.tsx', 'utf8');
const chart = fs.readFileSync('src/components/keuangan-arus.tsx', 'utf8');
const cases = [
  ['session income and expected cash are not mislabeled physical counted cash', () => {
    assert.ok(finance.includes("'Penerimaan Sesi'"));
    assert.ok(finance.includes("'Saldo Cash Sesi'"));
    assert.ok(finance.includes('Cash Diharapkan'));
    assert.ok(finance.includes("closingDetailAutomatic?'Wajib Setor Cash Sistem':'Cash Fisik'"), 'Physical cash and system obligation remain distinguishable in the detail popup');
    assert.ok(!finance.includes('Total Cash (Fisik)'));
  }],
  ['expected session cash is kept distinct from total session revenue', () => {
    assert.ok(finance.includes("summary['payments_total']"));
    assert.ok(finance.includes('rupiah(expectedCash)'));
    assert.ok(finance.includes("rpc('finance_auto_closing_preview'"));
    assert.ok(finance.includes('fresh.fingerprint !== autoClosing.data.fingerprint'));
  }],
  ['current FINAL path uses fingerprint-locked allocation, not legacy manual split', () => {
    assert.ok(finance.includes("rpc('close_finance_cash_session_allocated'"));
    assert.ok(finance.includes('calculateClosingAllocation('));
    assert.ok(finance.includes('current.fingerprint !== details.fingerprint'));
    assert.ok(finance.includes('_setor_amount: allocation.setor'));
    assert.ok(finance.includes('_dibawa_amount: allocation.dibawa'));
    assert.ok(finance.includes('_idempotency_key: details.idempotencyKey'));
    assert.ok(finance.includes('isTraining'));
    assert.ok(!finance.includes("rpc('close_finance_cash_session'"));
  }],
  ['actor fallback distinguishes absent audit id from unresolved employee', () => {
    assert.ok(finance.includes("'Identitas petugas tidak tercatat'"));
    assert.ok(finance.includes("'Profil petugas tidak tersedia'"));
    assert.ok(finance.includes('payment.recorded_by'));
  }],
  ['chart does not claim business net while excluding refunds', () => {
    assert.ok(chart.includes('Selisih Sesi (Belum Refund)'));
    assert.ok(!chart.includes('name="Arus Kas Bersih"'));
    assert.ok(!chart.includes('>Arus Kas Bersih</li>'));
  }],
];
for (const [name, run] of cases) { run(); console.log('PASS:', name); }
console.log(`No6 Closing UI source guard: ${cases.length}/${cases.length} PASS`);
