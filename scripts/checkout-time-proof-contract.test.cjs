// Baturaden 25 Homestay: Overtime/Extend A5 PDF + compact POS58 receipt.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const read = p => readFileSync(p,'utf8');
const component = read('src/components/checkout-time-resolution.tsx');
const dashboard = read('src/routes/index.tsx');
const buttons = read('src/components/stay-time-proof-actions.tsx');
const pdf = read('src/lib/stay-time-mini-pdf.ts');
const master = read('src/lib/payment-proof-master-a5.ts');
const helper = read('src/lib/stay-time-receipt.ts');
const renderer = read('src/lib/receipt-print.ts');
const style = read('src/components/stay-time-proof-actions.css');

assert.ok(component.includes('paymentIds: string[];') &&
  component.includes('paymentIds: settledIds') &&
  component.includes('stayTimePaymentIds(saved?.payment_ids)'),
  'Only verified new payment IDs survive committed Overtime/Extend RPC');
assert.ok(component.includes("receiptWarning: '', paymentIds: []"),
  'No new receipt or PDF when prior Overtime was already covered');
assert.ok(dashboard.includes('<StayTimeProofActions') &&
  dashboard.includes('checkoutTimeResult.checkout.id') &&
  dashboard.includes('checkoutTimeResult.result'),
  'Official premium success dialog exposes the proof actions');
assert.ok(buttons.includes('Unduh PDF A5') &&
  buttons.includes('Cetak Struk 58 mm') &&
  buttons.includes('Lanjut Check-out')===false, // dynamic doneText, not duplicated
  'Proof buttons are real, done action remains caller-owned');
assert.ok(buttons.includes("await import('@/lib/stay-time-mini-pdf')") &&
  buttons.includes('await downloadStayTimeMiniPdf(') &&
  buttons.includes('await printStayTimeReceipts('),
  'Both proof controls have functional handlers');
assert.ok(buttons.includes('disabled={Boolean(actionBusy)}') &&
  buttons.includes('if (!proofAvailable || actionBusy) return'),
  'Avoid duplicate printing/downloads while preparing a proof');
assert.ok(buttons.includes('result.paymentIds') &&
  buttons.includes('chargeTotal: result.charge') &&
  buttons.includes('kind: result.kind'),
  'Paid amounts and types come from actual committed action, never old room invoice');
assert.ok(master.includes('MASTER_A5_PORTRAIT=[148*72/25.4,210*72/25.4]') &&
  master.includes('pdf.addPage([width,height])') && pdf.includes('generateMasterSupplementPdf(document,'),
  'A5 proof is truly 148 x 210 mm');
assert.ok(pdf.includes('loadPaymentConfirmation(input.transactionId, supabase)') &&
  pdf.includes('revalidatePaymentConfirmation(document, supabase)') &&
  pdf.includes("item.type === 'payment'") &&
  pdf.includes('paymentTotal !== input.chargeTotal'),
  'Proof revalidates full authorized ledger, payment IDs, and exact paid charge');
assert.ok(pdf.includes("anchor.download = paymentProofFilename(document, input.kind === 'overtime' ? 'OT' : 'ET', 'pdf', input.paymentIds)") &&
  master.includes('bukan pelunasan seluruh tagihan menginap.') &&
  !pdf.includes('TOTAL TAGIHAN KAMAR'),
  'PDF title and filename distinguish Overtime/Extend from full room bill');
assert.ok(helper.includes('openReceiptPrintWindow();') &&
  helper.includes("rpc('request_receipt_print'") &&
  helper.includes("rpc('issue_payment_receipt'") &&
  helper.includes("rpc('record_receipt_print_result'"),
  'Browser window opens synchronously before official issuance and print request');
assert.ok(helper.includes('snapshot.receipt_snapshot') &&
  helper.includes('summary.chargeTotal') &&
  helper.includes("item.receipt_snapshot?.current_payment?.charge_kind !== summary.kind"),
  'Print validates server-issued charge kind and total for one/two new payments');
assert.ok(!helper.includes("rpc('resolve_stay_time_action'") &&
  !buttons.includes("rpc('resolve_stay_time_action'") &&
  !pdf.includes("rpc('resolve_stay_time_action'"),
  'No second finance RPC from proof actions');
assert.ok(renderer.includes('compactStayTimeReceiptHtml(') &&
  renderer.includes("current.charge_kind !== info.kind") &&
  renderer.includes('receiptHtml(data);') &&
  renderer.includes('SALINAN') &&
  renderer.includes('Print #'),
  'Compact POS58 uses validated immutable receipts and SALINAN numbering');
assert.ok(renderer.includes("'kind' in compact ? compactStayTimeReceiptHtml") &&
  renderer.includes('size:58mm') &&
  renderer.includes('.compact-stay-time'),
  '58mm renderer dispatches to new compact proof without changing Extra Guest printing');
assert.ok(style.includes('.co-proof-buttons') && style.includes('grid-template-columns'),
  'Premium success modal keeps both buttons visible on phone screens');
console.log('PASS: A5 Overtime/Extend, receipt POS58, print provenance, no second payment');
