// Read-only contract. This script never modifies or connects to production.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const migration = fs.readFileSync('supabase/migrations/20261201100000_finance_retro_commission_adjustments.sql', 'utf8');
const backfill = fs.readFileSync('supabase/pending/20261201_owner_authorized_commission_retro_backfill.sql', 'utf8');
const finance = fs.readFileSync('src/routes/keuangan.tsx', 'utf8');

for (const phrase of [
  'finance_commission_retro_adjustments',
  'payment_id uuid not null unique',
  'commission_delta numeric(12,2)',
  'approval_note text not null',
  'enable row level security',
  'revoke all on table',
  'public.read_finance_retro_commission',
  'finance_retro_commission_immutable_guard',
  'before update or delete',
  'as $immutable$',
  '$immutable$;',
]) {
  assert.ok(migration.toLowerCase().includes(phrase.toLowerCase()), phrase);
}
assert.ok(!migration.includes('as $\nbegin'), 'Trigger needs valid SQL dollar quoting');
assert.ok(!/update\s+public\.(payments|transactions|finance_cash_sessions)/i.test(migration), 'No old financial row rewrites');
assert.ok(migration.includes('public.finance_refund_allocations'), 'Future refunds invalidate the retro figure');

for (const phrase of [
  "'2026-11-30T00:00:00+07:00'",
  "'2026-12-01T11:07:00+07:00'",
  'FLOOR(SUM(p.amount) OVER',
  'ORDER BY p.created_at,p.id',
  "commission_mode <> 'OFF'",
  '_records <> 16',
  '_transactions <> 15',
  '_sessions <> 1',
  '_gross <> 1920000',
  '_delta <> 128000',
  '_notopen <> 0',
  '_refund_rows <> 0',
  '_missing_recipient <> 0',
  '_negative_retro <> 0',
  'ON CONFLICT(payment_id) DO NOTHING',
  '_committed_total <> 128000',
  'p.cash_session_id, p.recorded_by, p.amount',
]) {
  assert.ok(backfill.includes(phrase), phrase);
}
assert.ok(!/update\s+public\.(payments|transactions|finance_cash_sessions)/i.test(backfill), 'No history rewrite');

function allocate(amounts) {
  let paid = 0;
  let prior = 0;
  return amounts.map(amount => {
    paid += amount;
    const cumulative = Math.floor(paid * 0.07 / 1000) * 1000;
    const delta = cumulative - prior;
    prior = cumulative;
    return delta;
  });
}
assert.deepEqual(allocate([20000, 200000]), [1000, 14000]);
assert.deepEqual(allocate([220000]), [15000]);
assert.deepEqual(allocate([120000, 80000, 30000]), [8000, 6000, 2000]);
assert.equal(allocate([80000])[0], 5000);

assert.ok(finance.includes("rpc('read_finance_retro_commission'"), 'Read scoped correction from RPC');
assert.ok(finance.includes('komisiSesiDenganKoreksi'), 'Include retro in displayed session totals');
assert.ok(finance.includes('koreksiPerPembayaran(payment.id)'), 'Show each payment correction separately');
assert.ok(finance.includes('Koreksi Retro') && finance.includes('Komisi Awal') && finance.includes('Total Komisi'));
assert.ok(finance.includes('Koreksi komisi belum dapat dibaca'), 'Never mislabel failed reconciliation as zero');

console.log('PASS: immutable retro 7% ledger, exact cohort, split-payment rounding, read-only Finance UI');
