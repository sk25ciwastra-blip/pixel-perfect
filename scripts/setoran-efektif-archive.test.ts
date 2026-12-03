import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nilaiSetoran, setoranEfektif } from '../src/lib/setoran-efektif';

const common = { created_at: '2026-12-01T17:16:19.000Z' };
const legacy = [
  { ...common, id: '1', status: 'DITERIMA', amount: 985500, session_id: 's1' },
  { ...common, id: '2', status: 'DITOLAK', amount: 985500, session_id: 's1' },
  { ...common, id: '3', status: 'DITOLAK', amount: 985500, session_id: 's1' },
  { ...common, id: '4', status: 'DITOLAK', amount: 985000, session_id: 's1' },
];
const effective = setoranEfektif(legacy);
assert.equal(effective.length, 1, 'Legacy session shows only the one accepted deposit');
assert.deepEqual(effective.map(x => x.id), ['1'], 'Rejected retries must not appear in the normal list');
assert.equal(nilaiSetoran(effective), 985500, 'No Rp3.941.500 misleading raw aggregate');
assert.equal(nilaiSetoran(effective.filter(x => x.status === 'MENUNGGU_KONFIRMASI_OWNER')), 0);

const validMultiple = [
  ...legacy,
  { ...common, id: '5', status: 'DITERIMA', amount: 100000, session_id: 's2' },
  { ...common, id: '6', status: 'MENUNGGU_KONFIRMASI_OWNER', amount: 250000, session_id: 's3' },
  { ...common, id: '7', status: 'BELUM_DITERIMA', amount: 25000, session_id: 's3' },
];
const future = setoranEfektif(validMultiple);
assert.equal(future.length, 3, 'Never hide genuinely distinct accepted or pending deposits');
assert.equal(nilaiSetoran(future.filter(x => x.status === 'DITERIMA')), 1085500);
assert.equal(nilaiSetoran(future.filter(x => x.status === 'MENUNGGU_KONFIRMASI_OWNER')), 250000);
assert.equal(legacy.length, 4, 'Selector must never mutate original financial records');

const page = readFileSync('src/components/riwayat-setoran-keuangan.tsx', 'utf8');
assert.ok(page.includes('setoranEfektif(deposits)'), 'Actual ledger uses the selector');
const layout = readFileSync('src/components/keuangan-sesi-setoran-layout.css', 'utf8');
assert.ok(page.includes('kf-setoran-history-kpis') && layout.includes('.kf-halaman .kf-setoran-history-kpis'), 'Accepted and pending cards remain side by side on desktop');
assert.ok(!page.includes("'Total pengajuan'"), 'Remove raw-total card');
assert.ok(!page.includes("Object.entries(labels).map"), 'Rejected option must not invite misleading total in primary list');
assert.ok(page.includes("nilaiSetoran(approved)") && page.includes("nilaiSetoran(pending)"));
assert.ok(!page.includes('delete(') && !page.includes('update(') && !page.includes('insert('), 'Read-only history display');

console.log('PASS Setoran effective-only display: 1 accepted Rp985.500, 3 rejected preserved for audit, future valid Setoran not lost');
