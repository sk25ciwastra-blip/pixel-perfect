// Source contract only. No DB, payments, refunds or cash-session changes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync('src/routes/keuangan.tsx', 'utf8');
const first = source.indexOf('<div className="kf-kpis');
const last = source.indexOf("{selectedSession && tab === 'Arus Kas'", first);
assert.ok(first >= 0 && last > first, 'Session KPI cards exist');
const kpis = source.slice(first, last);
const expectedCards = {
  'Penerimaan Sesi': 'pembayaran',
  Cash: 'pembayaran',
  QRIS: 'pembayaran',
  Transfer: 'pembayaran',
  Komisi: 'transaksi',
  Refund: 'refund',
  Pengeluaran: 'pengeluaran',
};
for (const [name, unit] of Object.entries(expectedCards)) {
  const row = kpis.split('\n').find(line => line.trimStart().startsWith("['" + name + "',"));
  assert.ok(row, name + ' KPI row missing');
  assert.ok(row.includes(", '" + unit + "'],"), name + ' count unit must be ' + unit);
}
assert.ok(kpis.includes('sessionPayments.length'), 'Penerimaan counts individual payment records');
assert.ok(kpis.includes("byMethod('CASH').length") && kpis.includes("byMethod('QRIS').length"));
assert.ok(kpis.includes('new Set(sessionPayments.filter('), 'Komisi counts distinct transaction IDs');
assert.ok(kpis.includes('.map(payment => payment.transaction_id)).size'), 'Unique transactions are measured explicitly');
assert.ok(kpis.includes(': jumlah} {satuan}'), 'Cards must render semantic units while guarding unloaded commission count');
assert.ok(kpis.includes("judul === 'Komisi' && !retroReady ? '—' : jumlah"), 'Commission count fails closed before total is ready');
assert.ok(!kpis.includes('{jumlah} transaksi'), 'Do not mislabel every count as transactions');

const summaryStart = source.indexOf('<Panel judul="Status Setoran Sesi"');
const summaryEnd = source.indexOf("{tab === 'Sesi Kas' && sessions.rows.some", summaryStart);
assert.ok(summaryStart>first && summaryEnd>summaryStart,
  'Duplicate daily revenue/expense footer is replaced by distinct session deposit status');
const summary = source.slice(summaryStart,summaryEnd);
assert.ok(summary.includes('total(confirmedDeposits)') && summary.includes('confirmedDeposits.length'),
  'Confirmed Setoran amount and count are both shown');
assert.ok(summary.includes('total(waitingDeposits)') && summary.includes('waitingDeposits.length'),
  'Pending Setoran amount and count are both shown');
assert.ok(summary.includes('setoran dikonfirmasi') && summary.includes('pengajuan menunggu Owner'),
  'Deposit counts use correct units and do not claim transaction counts');
assert.ok(!summary.includes('{jumlah} transaksi'),
  'Setoran state never labels deposits as transactions');
assert.ok(summary.includes('deposits.error') && summary.includes('deposits.loading'),
  'Failed deposit queries must not look like zero received');
console.log('PASS: 7 finance KPIs retain count units; separate Setoran Sesi displays only accepted/pending deposits');
