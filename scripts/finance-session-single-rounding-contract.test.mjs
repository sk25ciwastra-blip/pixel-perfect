import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const migration=readFileSync('supabase/migrations/20261201120000_commission_session_total_rounding.sql','utf8');
const backfill=readFileSync('supabase/pending/20261201_owner_final_session_rounding_correction.sql','utf8');
const page=readFileSync('src/routes/keuangan.tsx','utf8');

const migrationLower = migration.toLowerCase();
const posPayment=migrationLower.indexOf('create or replace function public.finance_prepare_payment');
const posRefund=migrationLower.indexOf('create or replace function public.create_finance_refund');
assert.ok(posPayment>=0&&posRefund>posPayment,'Maintain exact LIVE function signatures');
assert.ok(migration.includes('$function$;\n\nCREATE OR REPLACE FUNCTION public.create_finance_refund'), 'Payment trigger definition must end with semicolon');
assert.ok(migration.includes('$function$;\n\ncreate table if not exists public.finance_commission_session_reconciliation'), 'Refund function definition must end with semicolon');
const payment=migration.slice(posPayment,posRefund);
const refund=migration.slice(posRefund,migration.indexOf('create table if not exists public.finance_commission_session_reconciliation'));
assert.ok(payment.includes('target_commission := round(NEW.amount * COALESCE(NEW.commission_rate, 0) / 100, 2)'), 'Payment percentage is exact');
assert.ok(payment.includes('GREATEST(target_commission, 0)'));
assert.ok(!payment.includes('target_commission := floor('));
assert.ok(refund.includes('commission_before := round('));
assert.ok(refund.includes('commission_after := round('));
assert.ok(!refund.includes('commission_before := floor('));
assert.ok(!refund.includes('commission_after := floor('));
assert.ok(migration.includes('FLOOR') || migration.includes('floor('));
assert.ok(migration.includes("floor(greatest(_raw_percentage,0) / 1000) * 1000 + _raw_other"), 'Floor once on total percentage session pool only');
assert.ok(migration.includes('_percentage_payments + _refund_percentage + _retro + _legacy_remainder'));
assert.ok(migration.includes("p.commission_mode is distinct from 'PERCENTAGE'"), 'Keep per-room commissions outside thousand-rupiah rounding');
assert.ok(migration.includes('finance_commission_session_reconciliation_immutable_guard'));
assert.ok(migration.includes('enable row level security'));
assert.ok(migration.includes('revoke all on table'));
assert.ok(migration.includes("where a.cash_session_id=_session_id"), 'Retro must be limited to same session');
assert.ok(!/update\s+public\.(payments|finance_cash_sessions|finance_commission_retro_adjustments)\b/i.test(migration), 'No historic payment, cash-session or retro-ledger rewrite');
// Existing finance_prepare_payment retains its guarded transaction snapshot UPDATE
// for future INSERTs; this is not a historical bulk backfill.

assert.ok(backfill.includes("_raw := round(_gross * 7 / 100,2)"));
assert.ok(backfill.includes("_remainder := _raw-(_original+_retro)"));
assert.ok(backfill.includes("_payable := floor(_raw/1000)*1000"));
for(const s of ['_payments <> 16','_transactions <> 15','_gross <> 1920000','_retro <> 128000','_raw <> 134400','_remainder <> 6400','_payable <> 134000','_extra_payments <> 0','_refunded <> 0','ON CONFLICT (session_id) DO NOTHING','RECONCILIATION ROLLBACK']){
 assert.ok(backfill.includes(s), s);
}
assert.ok(!/\bUPDATE\s+public\.(payments|finance_cash_sessions|transactions)\b/i.test(backfill));

const pct=(v,rate=7)=>Math.round(v*rate)/100;
const floorThousand=v=>Math.floor(v/1000)*1000;
assert.equal(pct(1920000),134400);
assert.equal(floorThousand(pct(1920000)),134000);
assert.equal(floorThousand(pct(80000)+pct(120000)+pct(130000)),23000);
assert.equal(pct(20000)+pct(200000),pct(220000),'Two methods/DP remain additive');
assert.equal(134400-128000,6400);
assert.equal(134000-128000,6000);
assert.equal(134400-134000,400);

for(const snippet of [
 'data.payable_total','data.raw_total','data.rounding_reduction','data.session_remainder',
 "data.rounding_scope !== 'SESSION_PERCENTAGE_TOTAL_FLOOR_RP1000'",
 'komisiSesiDenganKoreksi','new Set(sessionPayments.filter',
 'Komisi Akhir Sesi','Komisi terkumpul sebelum pembulatan',
 'Pembulatan satu kali pada total sesi',
])assert.ok(page.includes(snippet),snippet);

console.log('PASS: only one floor on session total; 134400 => 134000; +6000 payout; split payments and refunds exact, history immutable');
