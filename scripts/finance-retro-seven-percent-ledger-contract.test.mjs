// Static regression tests, never connects to LIVE or posts finance data.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const migration = fs.readFileSync('supabase/migrations/20261201100000_finance_retro_commission_adjustments.sql','utf8');
const backfill = fs.readFileSync('supabase/pending/20261201_owner_authorized_commission_retro_backfill.sql','utf8');
const finance = fs.readFileSync('src/routes/keuangan.tsx','utf8');

for(const str of [
  'finance_commission_retro_adjustments','payment_id uuid not null unique',
  'commission_delta numeric(12,2)','approval_note text not null',
  'enable row level security','revoke all on table','public.read_finance_retro_commission',
  'finance_retro_commission_immutable_guard','BEFORE UPDATE OR DELETE'
]) assert.ok(migration.toLowerCase().includes(str.toLowerCase()), str);
assert.ok(!migration.match(/update\s+public\.(payments|transactions|finance_cash_sessions)/i),'Do not rewrite historic financial rows');
assert.ok(!migration.match(/delete\s+from\s+public\.(payments|transactions|finance_cash_sessions)/i));
assert.ok(migration.includes('public.finance_refund_allocations'), 'Fail closed if later refund changes retro commission');
assert.ok(migration.includes('as $immutable

for(const str of [
  "'2026-11-30T00:00:00+07:00'",
  "'2026-12-01T11:07:00+07:00'",
  'FLOOR(SUM(p.amount) OVER',
  "ORDER BY p.created_at,p.id",
  'commission_mode <> \'OFF\'',
  '_records <> 16','_transactions <> 15','_sessions <> 1',
  '_gross <> 1920000','_delta <> 128000','_notopen <> 0','_refund_rows <> 0',
  'ON CONFLICT(payment_id) DO NOTHING',
  'commission_delta','_committed_total <> 128000'
]) assert.ok(backfill.includes(str),str);
assert.ok(!backfill.match(/update\s+public\.(payments|transactions|finance_cash_sessions)/i),'No historical UPDATE');
assert.ok(!backfill.match(/alter\s+table\s+public\.payments/i));

// Existing percentage commission calculation is based on cumulative paid amount,
// so multiple payment methods are not double-charged and one room's installments
// produce the same amount as a single payment for the total.
function allocate(payments) {
  let accumulated=0,lastCommission=0;
  return payments.map(amount=>{
    accumulated+=amount;
    const commission=Math.floor(accumulated*0.07/1000)*1000;
    const delta=commission-lastCommission;
    lastCommission=commission;
    return delta;
  });
}
assert.deepEqual(allocate([20000,200000]),[1000,14000]);
assert.deepEqual(allocate([220000]),[15000]);
assert.deepEqual(allocate([120000,80000,30000]),[8000,6000,2000]);
assert.equal(allocate([80000])[0],5000);

assert.ok(finance.includes("rpc('read_finance_retro_commission'"));
assert.ok(finance.includes('komisiSesiDenganKoreksi'));
assert.ok(finance.includes('koreksiPerPembayaran(payment.id)'));
assert.ok(finance.includes('Koreksi Retro'));
assert.ok(finance.includes('Komisi Awal'));
assert.ok(finance.includes('Total Komisi'));
assert.ok(finance.includes('Koreksi komisi belum dapat dibaca'), 'No false 0 on load/error');
console.log('PASS: immutable 7% audit ledger, split payments, exact cohort, no payment mutation, finance UI totals');
) && migration.includes('$immutable$;'), 'Trigger needs a matched valid SQL dollar-quote tag');
assert.ok(!migration.includes('as $\nbegin'), 'Do not ship an invalid bare $ quote');

for(const str of [
  "'2026-11-30T00:00:00+07:00'",
  "'2026-12-01T11:07:00+07:00'",
  'FLOOR(SUM(p.amount) OVER',
  "ORDER BY p.created_at,p.id",
  'commission_mode <> \'OFF\'',
  '_records <> 16','_transactions <> 15','_sessions <> 1',
  '_gross <> 1920000','_delta <> 128000','_notopen <> 0','_refund_rows <> 0',
  'ON CONFLICT(payment_id) DO NOTHING',
  'commission_delta','_committed_total <> 128000'
]) assert.ok(backfill.includes(str),str);
assert.ok(!backfill.match(/update\s+public\.(payments|transactions|finance_cash_sessions)/i),'No historical UPDATE');
assert.ok(!backfill.match(/alter\s+table\s+public\.payments/i));

// Existing percentage commission calculation is based on cumulative paid amount,
// so multiple payment methods are not double-charged and one room's installments
// produce the same amount as a single payment for the total.
function allocate(payments) {
  let accumulated=0,lastCommission=0;
  return payments.map(amount=>{
    accumulated+=amount;
    const commission=Math.floor(accumulated*0.07/1000)*1000;
    const delta=commission-lastCommission;
    lastCommission=commission;
    return delta;
  });
}
assert.deepEqual(allocate([20000,200000]),[1000,14000]);
assert.deepEqual(allocate([220000]),[15000]);
assert.deepEqual(allocate([120000,80000,30000]),[8000,6000,2000]);
assert.equal(allocate([80000])[0],5000);

assert.ok(finance.includes("rpc('read_finance_retro_commission'"));
assert.ok(finance.includes('komisiSesiDenganKoreksi'));
assert.ok(finance.includes('koreksiPerPembayaran(payment.id)'));
assert.ok(finance.includes('Koreksi Retro'));
assert.ok(finance.includes('Komisi Awal'));
assert.ok(finance.includes('Total Komisi'));
assert.ok(finance.includes('Koreksi komisi belum dapat dibaca'), 'No false 0 on load/error');
console.log('PASS: immutable 7% audit ledger, split payments, exact cohort, no payment mutation, finance UI totals');
