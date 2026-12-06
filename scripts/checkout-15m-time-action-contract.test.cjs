// No LIVE database writes. Source contracts for checkout policy, atomic RPC
// integration, and always-on monetary safeguards.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const ts=require('typescript');
const vm=require('node:vm');
const read=p=>readFileSync(p,'utf8');
const policy=read('src/lib/checkout-time-policy.ts');
const compiled=ts.transpileModule(policy,{compilerOptions:{
  module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
}}).outputText;
const ctx={exports:{},require(){throw new Error('No imports expected');}};
vm.runInNewContext(compiled,ctx);
const {checkoutTimeWindow,CHECKOUT_GRACE_MS,OVERTIME_HOURLY_RUPIAH}=ctx.exports;
const deadline='2026-12-06T12:00:00.000Z';
const now=time=>Date.parse(time);
assert.equal(CHECKOUT_GRACE_MS,900000);
assert.equal(OVERTIME_HOURLY_RUPIAH,50000);
assert.equal(checkoutTimeWindow(deadline,now('2026-12-06T12:15:00.000Z')).overdue,false,
  '15-minute grace is inclusive');
assert.equal(checkoutTimeWindow(deadline,now('2026-12-06T12:15:00.001Z')).overdue,true);
assert.equal(checkoutTimeWindow(deadline,now('2026-12-06T13:14:00Z')).startedHours,1);
assert.equal(checkoutTimeWindow(deadline,now('2026-12-06T13:15:00.001Z')).startedHours,2);
/* Owner 06 Dec 2026: per jam BERJALAN setelah toleransi, tanpa prorata. */
const approvedCases = [
  {time:'2026-12-06T12:14:59Z', billed:0},
  {time:'2026-12-06T12:15:00Z', billed:0},
  {time:'2026-12-06T12:16:00Z', billed:1},
  {time:'2026-12-06T13:15:00Z', billed:1},
  {time:'2026-12-06T13:16:00Z', billed:2},
  {time:'2026-12-06T14:15:00Z', billed:2},
  {time:'2026-12-06T14:16:00Z', billed:3},
];
for(const item of approvedCases) {
  const hours=checkoutTimeWindow(deadline,now(item.time)).startedHours;
  assert.equal(hours,item.billed,'Approved Rp50k/hour boundary: '+item.time);
  assert.equal(hours*OVERTIME_HOURLY_RUPIAH,item.billed*50000);
}

assert.equal(checkoutTimeWindow(null,Date.now()).overdue,true,'missing deadlines fail closed');
const popup=read('src/components/checkout-premium-popup.tsx');
const view=read('src/routes/index.tsx');
const resolution=read('src/components/checkout-time-resolution.tsx');
const migration=read('supabase/pending/20261206_checkout_15m_overtime_extend_ATOMIC_DRAFT.sql');
const popupCss=read('src/components/checkout-premium-popup.css');
const drizzleMigration=read('drizzle/migrations/0018_checkout_time_grace_resolution.sql');
const drizzleJournal=JSON.parse(read('drizzle/migrations/meta/_journal.json'));
assert.ok(drizzleJournal.entries.some(e=>e.idx===18&&e.tag==='0018_checkout_time_grace_resolution'),
  'Correct native Drizzle migration history entry exists');
assert.equal(drizzleMigration.trim(),
  migration.replace('\nBEGIN;\n','\n').replace('\nCOMMIT;','').trim(),
  'Registered Drizzle migration contains same checksum-guarded SQL as staged source');

assert.ok(!popup.includes('Total Tagihan'), 'Do not confuse paid room price with checkout charge');
assert.ok(!popup.includes('Total Transaksi'), 'Completed checkout should not look like another bill');
assert.ok(popup.includes("waktuWib(checkout.endsAt)"),'Official ends_at displayed');
assert.ok(popup.includes("needsAction ? ("),'Overdue choice is explicit');
assert.ok(popup.includes('onOvertime') && popup.includes('onExtend'));
assert.ok(popup.includes('Overtime') && popup.includes('Extend'));
assert.ok(view.includes("checkoutTimeWindow(item.ends_at, Date.now()).overdue"),
  'Button click rechecks current clock before RPC checkout');
assert.ok(view.includes('checkoutOvertimeApprovedId !== item.id'),'Post-grace checkout requires paid action');
assert.ok(view.includes('checkoutTimeMode') && view.includes('CheckoutTimeResolution'));
assert.ok(view.includes('sessionId={checkoutSessionId}'),'Payment requires open cash session');
assert.ok(view.includes('packages={packages.rows}'),'Extend uses official packages');
assert.ok(view.includes('rpc(') && view.includes('check_out_transaction'),
  'Existing checkout RPC preserved');
assert.ok(resolution.includes("rpc('quote_stay_time_action'") &&
  resolution.includes("rpc('resolve_stay_time_action'"),
  'Real server quotes and atomic finance writes; no local fake settlement');
assert.ok(resolution.includes('setRequestKey(crypto.randomUUID())') &&
  resolution.includes('_request_idempotency_key: requestKey'),
  'Idempotent request reused for ambiguous transport retries');
assert.ok(resolution.includes("'Cash','QRIS','Transfer'") &&
  resolution.includes('second') && resolution.includes('invalidSplit'),
  'Cash, QRIS and Transfer allow two distinct positive components');
assert.ok(resolution.includes("rpc('issue_payment_receipt'"),
  'Official immutable receipts issued per additional payment');
assert.ok(!resolution.includes("supabase.from('payments').insert"),
  'Do not write payments from browser');
assert.ok(migration.includes('BEGIN;') && migration.trim().endsWith('COMMIT;'),
  'Live migration applies atomically, not piecemeal');
assert.ok(migration.includes("md5(pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure))"),
  'Exact Checkout source guard prevents patching unknown function');
assert.ok(migration.includes('CREATE TABLE public.stay_checkout_release_guard') &&
  migration.includes('VALUES(true,false,NULL)') &&
  migration.includes('WHERE only_row=true AND enabled'),
  'Backend enforcement is safely OFF until matched frontend publishes and Owner tests it');
assert.ok(migration.includes('REVOKE ALL ON public.stay_checkout_release_guard FROM PUBLIC,anon,authenticated'),
  'No cashier can silently change rollout gate through REST');
assert.ok(migration.includes('ENABLE ROW LEVEL SECURITY') &&
  migration.includes('REVOKE ALL ON public.stay_time_actions FROM PUBLIC,anon,authenticated'),
  'New ledger table not directly exposed');
assert.ok(migration.includes('OWNER APPROVED 2026-12-06') &&
  migration.includes('Rp50.000 setiap jam yang mulai berjalan'),
  'Official Owner-approved overtime policy recorded in migration');
assert.ok([...migration.matchAll(/CEIL\(EXTRACT\(EPOCH FROM/g)].length >= 3 &&
  migration.includes('additional_hours * 50000') &&
  migration.includes('GREATEST(required_hours-paid_hours,0)*50000'),
  'Quote, checkout guard and atomic charge use exactly the same hour rounding');
assert.ok(migration.includes('guard_checkout_grace_resolution(selected_transaction.id)'),
  'Backend checkout rejects unpaid late stays, not only frontend');
assert.ok(migration.includes('deadline_before=stay.ends_at') &&
  migration.includes('hours_required-hours_paid'),
  'Overtime only charges for unpaid started hours of current deadline');
assert.ok(migration.includes('next_deadline := stay.ends_at + (package_record.duration_minutes'),
  'Extend starts at original deadline without a free gap');
assert.ok(migration.includes("other.status='booking'") &&
  migration.includes('other.scheduled_check_in < next_deadline'),
  'Extend prevents collisions with upcoming Booking');
assert.ok(migration.includes('paid_before - refund_before <> COALESCE(stay.price_snapshot,0) + charged_before'),
  'Overtime/Extend cannot bypass previous invoice/refund settlement');
assert.ok(migration.includes('finance_cash_sessions s') &&
  migration.includes("s.status='OPEN'"), 'Payment requires authorized open session');
assert.ok(migration.includes('commission_mode=\'PER_ROOM\' THEN commission_mode:=\'OFF\''),
  'Per-room commission not duplicated by extra time');
assert.ok(migration.includes('kind,amount,processed_by') &&
  migration.includes('charge_event_id'), 'Finance charge ledger + payments linked');
assert.ok(migration.includes('REVOKE ALL ON FUNCTION public.resolve_stay_time_action'),
  'New security-definer function does not inherit PUBLIC execution');
assert.ok(popupCss.includes('.co-time-choices') &&
  popupCss.includes('.co-time-methods'), 'Branded choices and payment methods visible');
console.log('PASS: checkout price removal, 15-minute guard, official Overtime/Extend, no duplicate finance');
