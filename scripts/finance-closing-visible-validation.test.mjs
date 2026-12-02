// Closing UI: visible validation contract for the currently approved automatic flow.
// Source-only; never touches Cloud, sessions, cash, refunds, or other LIVE records.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync('src/routes/keuangan.tsx', 'utf8');
const validator = readFileSync('src/lib/finance-closing-count.ts', 'utf8'); // legacy helper stays protected
const closing = page.slice(page.indexOf('function showClosingError('),page.indexOf('async function submitAutoDeposit('));
const form = page.slice(page.indexOf('data-panel="closing" id="keuangan-closing"'), page.indexOf("selectedSession && tab === 'Riwayat'"));
assert.ok(closing.length > 1000 && form.length > 300, 'Closing source sections must be present');
assert.ok(closing.includes('setClosingInlineError(error)'), 'Expose errors in a visible Closing panel');
assert.ok(closing.includes("document.getElementById('closing-inline-error')?.scrollIntoView"), 'Scroll to Closing error');
assert.ok(form.includes('id="closing-inline-error" role="alert"'), 'Error beside Final Closing action');
assert.ok(form.includes("autoClosing.isError") && form.includes("autoClosing.error?.message"), 'Explain when official numbers cannot be verified');
assert.ok(form.includes("data-closing-auto-readonly"), 'Keep system-derived amounts read-only');
assert.ok(form.includes('autoClosing.data.wajib_setor_cash'), 'Display official Cash obligation');
assert.ok(form.includes('selectedSession.status !== \'OPEN\''), 'Prevent double FINAL');
assert.ok(form.includes('disabled={busy || !autoClosing.isSuccess'), 'Block Closing without validated preview');
assert.ok(closing.includes("rpc('finance_auto_closing_preview'"), 'Server-side authoritative preflight');
assert.ok(closing.includes('fresh.fingerprint !== autoClosing.data.fingerprint'), 'Detect changed sessions before confirmation');
assert.ok(closing.includes('setClosingConfirm({'), 'First premium confirmation is read-only');
assert.ok(closing.includes('setAllocationDialog({'), 'Allocation is explicit after confirmation');
assert.ok(closing.includes('calculateClosingAllocation('), 'Setor and Dibawa must conserve Cash obligation');
assert.ok(closing.includes('current.fingerprint !== details.fingerprint'), 'Recheck fingerprint before actual write');
assert.ok(closing.includes("rpc('close_finance_cash_session_allocated'"), 'Use current atomic Closing RPC');
for (const name of ['_expected_fingerprint: details.fingerprint','_setor_amount: allocation.setor','_dibawa_amount: allocation.dibawa','_idempotency_key: details.idempotencyKey']) {
  assert.ok(closing.includes(name), 'Protected FINAL parameter missing: '+name);
}
assert.ok(!closing.includes('window.confirm('), 'Never regress to a browser confirm');
assert.ok(page.includes('data-closing-confirm-dialog') && page.includes('data-closing-allocation-dialog'), 'Two premium dialogs exist');
// Legacy count/variance code remains available for historical Closing safeguards; do not delete it.
assert.ok(validator.includes('Total alokasi Cash harus sama dengan uang fisik yang dihitung'));
assert.ok(validator.includes('Tuliskan alasan selisih kas sebelum Closing'));
console.log('PASS: Automatic Closing shows errors, requires current preview/confirmation and an atomic conserved Setor/Dibawa allocation');
