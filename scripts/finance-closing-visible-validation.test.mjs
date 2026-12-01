// Regression: missing physical count or allocation must produce visible feedback.
// This test is read-only: no Cloud, cash session closing, or financial mutation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page=readFileSync('src/routes/keuangan.tsx','utf8');
const validator=readFileSync('src/lib/finance-closing-count.ts','utf8');
const closing=page.slice(page.indexOf('function showClosingError('),page.indexOf('async function submitDeposit()'));
const form=page.slice(page.indexOf('data-panel="closing" id="keuangan-closing"'),page.indexOf("selectedSession && tab === 'Riwayat'",page.indexOf('data-panel="closing"')));
assert.ok(closing.includes('reviewClosingCash(expectedCash, physicalCashCount, allocationCash, closingReason)'), 'Keep physical count, allocation and variance validation');
assert.ok(closing.includes("showClosingError(review.error, field)"), 'Show preflight errors in Closing panel');
assert.ok(closing.includes("setClosingInlineError(error)"), 'Write local error at visible panel');
assert.ok(closing.includes("document.getElementById(elementId)"), 'Move to invalid field');
assert.ok(closing.includes("el?.querySelector<HTMLInputElement>('input')?.focus"), 'Focus relevant input');
assert.ok(closing.includes("!/^\\d+$/.test(physicalCashCount.trim())"), 'Classify actual whole-rupiah input correctly');
assert.ok(!closing.includes("!/^\\\\d+$/.test(physicalCashCount.trim())"), 'Reject broken overescaped digit pattern');
assert.ok(closing.includes("showClosingError('Pilih penerima uang Di Laci"), 'Enforce handoff recipient');
assert.ok(closing.includes("angka(setorTransfer) !== transferTercatat"), 'Transfer allocation must match recorded amount');
assert.ok(closing.includes("rpc('finance_closing_count_contract_version')"), 'Backend gate unchanged');
assert.ok(closing.includes("rpc('close_finance_cash_session'"), 'Use protected closing RPC');
assert.ok(closing.includes('physical_cash_count: counted'), 'Use real typed physical cash count');
assert.ok(closing.includes("window.confirm("), 'Explicit confirmation still required');
assert.ok(!form.includes('disabled={busy || !hasExpectedCash || !countedClosingReady}'), 'Button must explain invalid/incomplete input rather than silently disable');
assert.ok(form.includes('disabled={busy}'), 'Block double submission while busy');
assert.ok(form.includes('id="closing-physical-field"') && form.includes('id="closing-allocation-field"'), 'Expose and identify both required fields');
assert.ok(form.includes('id="closing-inline-error" role="alert"'), 'Show errors beside the button');
assert.ok(!form.includes('<details className="mt-3 rounded-md border border-gold/10'), 'Mandatory allocation cannot be hidden in collapsed details');
assert.ok(validator.includes('Total alokasi Cash harus sama dengan uang fisik yang dihitung'), 'Never bypass real cash count');
assert.ok(validator.includes('Tuliskan alasan selisih kas sebelum Closing'), 'Keep reason for cash variance');
console.log('PASS: Final Closing button gives visible errors and prompts real physical count + allocation; backend guards unchanged');
