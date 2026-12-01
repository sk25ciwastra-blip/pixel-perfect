// Source contract only. No DB, payments, refunds or cash-session changes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync('src/routes/keuangan.tsx', 'utf8');
const first = source.indexOf('<div className="kf-kpis');
const last = source.indexOf("{selectedSession && tab === 'Komisi'", first);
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

const summaryStart = source.indexOf("['Total Penerimaan', Number(summary['payments_total']");
const summaryEnd = source.indexOf('{detailTrx &&', summaryStart);
const summary = source.slice(summaryStart, summaryEnd);
for (const [name, unit] of Object.entries({
  'Total Penerimaan': 'pembayaran',
  Pengeluaran: 'pengeluaran',
  Refund: 'refund',
  'Setoran (Terkonfirmasi)': 'setoran',
  'Setoran (Menunggu)': 'setoran',
})) {
  const row = summary.split('\n').find(line => line.trimStart().startsWith("['" + name + "',"));
  assert.ok(row?.includes(", '" + unit + "'],"), name + ' summary unit must be ' + unit);
}
assert.ok(summary.includes('{jumlah} {satuan}'), 'Summary rows have accurate unit labels');
assert.ok(!summary.includes('{jumlah} transaksi'), 'Summary should not mislabel refund/expenses as transactions');
console.log('PASS: 7 finance KPIs and 5 summary rows use accurate units; commission counts distinct transactions');
