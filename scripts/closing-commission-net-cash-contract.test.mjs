import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const route = readFileSync('src/routes/keuangan.tsx','utf8');
const sql = readFileSync('supabase/pending/20261202_closing_commission_cash_net_RELEASE_GATE.sql','utf8');
const closing = route.slice(route.indexOf('  async function closeSession()'),route.indexOf('  async function submitDeposit()'));
const expected = (opening,cash,expense,refund,commission) => opening + cash - expense - refund - commission;

assert.equal(expected(0,2300000,1087500,0,228000),984500);
assert.equal(expected(0,270000,82000,0,0),188000);
assert.ok(route.includes("closingCommission = retroCommission.isSuccess ? retroCommission.data.payable"),'use canonical session-level rounded total');
assert.ok(route.includes("netCashExpected = expectedCash !== null && closingCommission !== null"),'net cash computed explicitly');
assert.ok(closing.includes("reviewClosingCash(netCashExpected, physicalCashCount"),'physical variance references net cash');
assert.ok(closing.includes("_allocation: {") && closing.includes("commission_paid_cash: closingCommission ?? 0"),'payout sent to server for atomic settlement');
assert.ok(closing.includes("!commissionClosingReady || !retroCommission.isSuccess"),'fail closed if authoritative backend unavailable');
assert.ok(closing.includes("!commissionPaidCashConfirmed"),'require physical payout confirmation');
assert.ok(route.includes("data-closing-commission-breakdown"),'render visible breakdown');
assert.ok(route.includes("Cash Fisik Setelah Pembayaran Komisi"),'explicit physical cash label');
assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS public.finance_closing_commission_payouts"),'auditable payout');
assert.ok(sql.includes("commission_payload := public.read_finance_retro_commission(_session_id)"),'backend recomputes payout');
assert.ok(sql.includes("commission_paid_cash <> commission_total"),'reject client payout manipulation');
assert.ok(sql.includes("possible_prior_commission_expenses > 0"),'avoid known double deduction');
assert.ok(sql.includes("expected_cash := gross_expected_cash - commission_paid_cash"),'net official expected cash');
assert.ok(sql.includes("'cash_before_commission', gross_expected_cash"),'snapshot breakdown preserved');
assert.ok(sql.includes("'commission_due', commission_total"),'snapshot commission preserved');
assert.ok(sql.includes("'commission_paid_cash', commission_paid_cash"),'snapshot payout preserved');
assert.ok(!sql.includes("UPDATE public.finance_cash_sessions SET closing_snapshot ="),'no retroactive write');
console.log('PASS Closing commission cash net source contract: 19 checks');
