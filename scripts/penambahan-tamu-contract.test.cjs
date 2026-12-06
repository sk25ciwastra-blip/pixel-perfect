const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const read = name => readFileSync(name,'utf8');
const modal = read('src/components/tambah-tamu-action.tsx');
const detail = read('src/components/detail-transaksi.tsx');
const success = read('src/components/check-in-berhasil.tsx');
const rpc = read('supabase/pending/20261206_add_guests_to_active_transaction_DRAFT.sql');
const type = read('src/lib/dashboard-activity-type.ts');
const receipt = read('src/lib/extra-guest-receipt.ts');
const paymentCss = read('src/components/tambah-tamu-reference.css');

assert.ok(modal.includes("extraGuestAktif(window.location.hostname)"), 'Existing Owner/backend/host gate required');
assert.ok(modal.includes("rpc('add_extra_guests'"), 'All mutations through guarded RPC');
assert.ok(!modal.includes(".from('transactions').update"), 'No browser-side transaction mutation');
assert.ok(modal.includes('hitungPenambahanTamu'), 'Uses incremental, not total repeat fee');
assert.ok(modal.includes('secondMethod'), 'Supports two payment methods');
assert.ok(modal.includes('needsAssistedContext'), 'Cash session helper context handled');
assert.ok(modal.includes('_expected_guest_count: guestCount'), 'Stale guest count checked');
assert.ok(modal.includes('_idempotency_key: requestKey'), 'Stable retry key');
assert.ok(modal.includes('setSuccess('), 'Success confirmation');
assert.ok(detail.includes('<TambahTamuAction'), 'Detail Transaksi entry point');
assert.ok(success.includes('<TambahTamuAction'), 'Booking/check-in success entry point');
assert.ok(detail.includes('Jumlah Tamu'), 'Current guest count shown');
assert.ok(detail.includes('EXTRAGUEST'), 'Charge payment shown in history');
assert.ok(type.includes('extraguest'), 'Recent activity type supported');
assert.ok(rpc.includes("tx.status NOT IN ('booking','check_in')"), 'Only active booking/check-in');
assert.ok(rpc.includes("public.finance_training_is_restricted(actor)"), 'Training forbidden');
assert.ok(rpc.includes("to_jsonb(tx)->>'demo_archived_at' IS NOT NULL"), 'Archived demo disabled even when STAGING lacks demo archive column');
assert.ok(rpc.includes('FOR UPDATE'), 'Sequential locked addition');
assert.ok(rpc.includes("additional_paid_count*50000"), 'Server recomputes charge');
assert.ok(rpc.includes("payment_owner := actor"), 'Assisted cashier payments preserve actual operator');
assert.ok(rpc.includes("tx.extra_guest_count IS DISTINCT FROM"), 'Reject corrupt previous guest counts');
assert.ok(rpc.includes("tx.extra_guest_charge IS DISTINCT FROM"), 'Reject corrupt previous charge totals');
assert.ok(rpc.includes("ADD COLUMN IF NOT EXISTS guest_count"), 'Legacy STAGING guest count schema is forward-compatible');
assert.ok(rpc.includes('extra_guest_count=new_paid_count'), 'Guest count persisted');
assert.ok(rpc.includes('price_snapshot=tx.price_snapshot+due'), 'Invoice increment only');
assert.ok(rpc.includes("'extra_guest'"), 'Persisted charge event type');
assert.ok(rpc.includes('payment_request IS DISTINCT FROM'), 'Idempotent payment request bound');
assert.ok(rpc.includes('INSERT INTO public.activity_logs'), 'Append-only audit');
assert.ok(rpc.includes('SET search_path TO'), 'Scoped function path');
assert.ok(!rpc.includes('UPDATE public.payments'), 'Never rewrite historic payments');
// Owner-approved Check-in-style choices and post-commit receipt actions.
assert.ok(modal.includes("aria-pressed={selected}") && modal.includes("(['Cash', 'QRIS', 'Transfer'] as const)"),
  'Payment selection is three accessible buttons, no native dropdown');
assert.ok(!modal.includes('<select'), 'No payment select dropdowns remain');
assert.ok(modal.includes('METODE PEMBAYARAN (MAKS. 2)'), 'Maximum two methods displayed');
assert.ok(modal.includes('Konfirmasi & Terbitkan Struk'), 'Owner-approved primary button text');
assert.ok(modal.includes('setSuccess(') && modal.includes('setNewPaymentIds(paymentIds)'),
  'Payment success is committed before receipt issue');
assert.ok(modal.includes("await issueExtraGuestReceipts(paymentIds)") && modal.includes("setReceiptStatus('failed')"),
  'Failed receipt issue never marks committed payment as failed');
assert.ok(modal.includes('await downloadExtraGuestMiniPdf(') &&
  modal.includes('digitalProof.pdfAvailable'),
  'A6 PDF uses the existing role-protected button gate');
const miniPdf = read('src/lib/extra-guest-mini-pdf.ts');
assert.ok(miniPdf.includes('loadPaymentConfirmation(') && miniPdf.includes('revalidatePaymentConfirmation('),
  'A6 PDF reuses authenticated full-ledger checks and final revalidation');
assert.ok(modal.includes('onClick={() => void printReceipt()}'),
  'Physical print only from a user click');
assert.ok(modal.includes('printKeys.current'), 'Print request keys retained for safe retry');
assert.ok(receipt.includes("rpc('issue_payment_receipt'") && receipt.includes("rpc('request_receipt_print'"),
  'Only official receipt RPCs used, scoped to new payment IDs');
assert.ok(receipt.includes("openReceiptPrintWindow()") && receipt.includes("openReceiptPrintPreview(receipts, popup, compact)"),
  'Shared 58mm renderer reused with popup-blocker safe opening');
assert.ok(receipt.includes("'PRINT_DIALOG_OPENED'"), 'Print dialog not falsely recorded as physically printed');
assert.ok(!receipt.includes("rpc('add_extra_guests'"), 'Receipt retry must never re-run add guest');
assert.ok(paymentCss.includes('.extra-guest-methods') && paymentCss.includes('[aria-pressed="true"]'),
  'Gold-highlighted Check-in payment buttons use scoped styles');
console.log('PASS: addon guest action gated, atomic server-based, invoice/finance/audit and reuse guard');
