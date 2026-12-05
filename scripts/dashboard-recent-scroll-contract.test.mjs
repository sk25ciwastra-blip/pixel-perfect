import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync('src/routes/index.tsx', 'utf8');
const css = readFileSync('src/components/dashboard-panel.css', 'utf8');
const section = source.slice(source.indexOf('{/* Transaksi terbaru */}'), source.indexOf('{/* Tiga modul analitik berjajar */}'));
assert.ok(section.includes('db-recent-transactions-panel flex min-h-0 min-w-0 flex-col overflow-hidden'), 'right panel retains height-safe layout');
assert.ok(section.includes('db-activity-table mx-4 mb-4 min-h-0 min-w-0 flex-1 overflow-auto'), 'recent table fills remainder and scrolls');
assert.ok(section.includes('aria-label="Daftar aktivitas terbaru yang dapat digulir"'), 'scroll region identified');
assert.ok(section.includes('transaksiTerbaru.map((t)'), 'all latest source records remain accessible');
assert.ok(section.includes('rupiah(t.nominal)') && section.includes('jamWib(t.waktu)'), 'amount and WIB time unchanged');
assert.ok(section.includes('setDetailTransactionId(t.trxId)') && section.includes('setDetailExpenseId(t.expenseId)'), 'detail actions preserved');
assert.ok(css.includes('height: 32rem;') && css.includes('.db-room-transactions-row > .db-panel-operasional'), 'equal desktop panel heights retained');
assert.ok(css.includes('.db-activity-table {\n  min-height: 0;\n  max-height: none;\n  flex: 1 1 auto;\n  overflow: auto;'), 'only warm-white table scrolls');
assert.ok(css.includes('overscroll-behavior: contain;') && css.includes('scrollbar-gutter: stable;'), 'scroll confined to table');
assert.ok(css.includes('.db-recent-transactions-panel {\n    height: 30rem;'), 'stacked panel matches Status Kamar fixed height');
assert.ok(css.includes('.db-room-status-panel,\n  .db-recent-transactions-panel {\n    height: 26rem;'), 'mobile panel matches Status Kamar fixed height');
assert.ok(!section.includes('max-h-[330px]'), 'removed old hard list height');
console.log('PASS Dashboard activity: fixed heights, scroll, complete records and detail actions (12 assertions)');
