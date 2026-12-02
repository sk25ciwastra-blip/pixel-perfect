import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ledger=readFileSync('src/components/riwayat-setoran-keuangan.tsx','utf8');
const page=readFileSync('src/routes/keuangan.tsx','utf8');
const pending=readFileSync('supabase/pending/20261202_issue256_single_pending_deposit_RELEASE_GATE.sql','utf8');

assert.ok(ledger.includes("status === 'DITERIMA'"),'accepted only from recorded decision');
assert.ok(ledger.includes("status === 'MENUNGGU_KONFIRMASI_OWNER'"),'pending separated');
assert.ok(ledger.includes("wib(d.confirmed_at)"),'show decision timestamp');
assert.ok(ledger.includes("selected.decision_reason"),'show decision reason');
assert.ok(ledger.includes("d.session_id"),'session association visible');
assert.ok(ledger.includes("selected.confirmed_by"),'who decided');
assert.ok(page.includes("<RiwayatSetoranKeuangan"),'ledger mounted on focused Setoran view');
assert.ok(page.includes("amount('setor_cash')"),'closing planned cash allocation surfaced');
assert.ok(page.includes("d.status === 'DITERIMA' && (d.method === 'CASH' || d.method === 'Transfer')"),'only confirmed Cash/Transfer is counted as Owner received');
assert.ok(pending.includes("FOR UPDATE"),'serialize concurrent submit');
assert.ok(pending.includes("BEFORE INSERT OR UPDATE"),'protect insert and transition');
assert.ok(!pending.includes("DELETE FROM public.finance_deposits"),'no legacy deletion');
console.log('PASS Issue256 ledger: 12/12 history, acceptance, snapshot and duplicate safety contracts');
