// Source+pure renderer contract. No LIVE, network, printer or financial RPC.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const src = fs.readFileSync('src/lib/receipt-print.ts', 'utf8');
const out = ts.transpileModule(src, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
} }).outputText;
const rateContext={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/year-end-pricing.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,rateContext);
const context = { exports: {}, require(name) {
  if (name === './year-end-pricing') return rateContext.exports;
  if (name === '../assets/receipt-thermal-logo-monochrome.png?inline') {
    return { default: 'data:image/png;base64,OFFICIAL-LOGO-FIXTURE' };
  }
  if (name === '@/lib/data-live') return { rpc() { throw new Error('No RPC in pure tests'); } };
  if (name === '@/lib/feature-flags') return { featureFlags: { receipt58mm: false } };
  if (name === '@/integrations/supabase/client') return { supabase: {} };
  throw new Error('Unexpected import ' + name);
} };
vm.runInNewContext(out, context);
const { compactExtraGuestReceiptHtml, receiptHtml } = context.exports;

const data = {
  print_request_id: 'fake', print_no: 1, copy_label: '', status: 'READY',
  template_snapshot: { language: 'en', paper_width_mm: 58,
    blocks: ['header','transaction_details','description','payment_history','current_payment','totals','footer']
      .map(key => ({ key })), header: { title: 'Baturaden 25 Homestay' },
    footer: { thank_you: 'Thank you for your visit' },
  },
  receipt_snapshot: {
    registration_number: 'BTRDTRX-DEMO', payment_reference: 'PAY-ADDON-DEMO',
    transaction_type: 'WALK_IN', room: { number: '02', type: 'Standard' },
    package: 'Paket 2 Jam', actual_check_in: '2026-12-06',
    extra_guest_charge: 50000, extra_guest_count: 1,
    total_bill: 170000, total_paid: 170000,
    outstanding_balance: 0, payment_status: 'PAID IN FULL',
    current_payment: { charge_kind: 'extra_guest', method: 'QRIS',
      kind: 'payment', amount: 50000, created_at: '2026-12-06' },
    payment_history: [{ kind: 'payment', method: 'Cash', amount: 120000, created_at: 'OLD PAYMENT SHOULD BE OMITTED' }],
  },
};
const compact = {
  addedCount: 1, currentGuestCount: 3,
  chargeTotal: 50000, paymentCount: 1,
};
const html = compactExtraGuestReceiptHtml(data, compact);
assert.ok(html.includes('class="receipt compact-extra-guest"'));
assert.ok(html.includes('BUKTI TAMU TAMBAHAN'));
assert.ok(html.includes('Baturaden 25 Homestay'));
assert.ok(html.includes('thermal-logo') && html.includes('OFFICIAL-LOGO-FIXTURE'));
assert.ok(html.includes('BTRDTRX-DEMO'));
assert.ok(html.includes('PAY-ADDON-DEMO'));
assert.ok(html.includes('02 / Standard'));
assert.ok(html.includes('DIBAYAR · QRIS'));
assert.ok(html.includes('Rp&nbsp;50.000') || html.includes('Rp 50.000') || html.includes('Rp50.000') || html.includes('Rp 50.000'));
assert.ok(!html.includes('OLD PAYMENT SHOULD BE OMITTED'));
assert.ok(!html.includes('PAYMENT HISTORY') && !html.includes('TOTAL PAID') && !html.includes('Paket 2 Jam'));
assert.ok(receiptHtml(data).includes('PAYMENT HISTORY'), 'Original regular receipt remains unchanged.');
const copy = compactExtraGuestReceiptHtml({ ...data, print_no: 3 }, compact);
assert.ok(copy.includes('SALINAN 2/COPY 2'), 'Official copy labels preserved');
assert.throws(() => compactExtraGuestReceiptHtml({
  ...data, receipt_snapshot: { ...data.receipt_snapshot, current_payment: {
    ...data.receipt_snapshot.current_payment, charge_kind: 'room_transfer',
  } },
}, compact), /Snapshot struk Tambah Tamu/);
assert.throws(() => compactExtraGuestReceiptHtml(data, { ...compact, chargeTotal: -1 }), /Snapshot struk Tambah Tamu/);
const split = compactExtraGuestReceiptHtml(data, { ...compact, paymentCount: 2 });
assert.ok(split.includes('Pembayaran dibagi menjadi 2 struk'));

const pdf = fs.readFileSync('src/lib/extra-guest-mini-pdf.ts', 'utf8');
assert.ok(pdf.includes('148 * 72 / 25.4') && pdf.includes('210 * 72 / 25.4'), 'A5 portrait exact mm size');
assert.ok(pdf.includes('loadPaymentConfirmation(') && pdf.includes('revalidatePaymentConfirmation('),
  'Both authorized read and final ledger revalidation required');
assert.ok(pdf.includes('item.id === id') && pdf.includes("item.type === 'payment'"),
  'Only new payment IDs appear in the compact PDF');
assert.ok(pdf.includes('paymentTotal !== input.chargeTotal'), 'Prevent inaccurate paid totals');
assert.ok(!pdf.includes("rpc('add_extra_guests'") && !pdf.includes('issue_payment_receipt('),
  'PDF read path has no finance or receipt mutations');
const action = fs.readFileSync('src/components/tambah-tamu-action.tsx','utf8');
assert.ok(action.includes('downloadExtraGuestMiniPdf(') && action.includes('printExtraGuestReceipts('));
assert.ok(action.includes('Unduh PDF A5') && action.includes('Cetak Struk Ringkas'));
assert.ok(action.includes('chargeTotal: confirmedCharge') && action.includes('paymentCount: newPaymentIds.length'));
const print = fs.readFileSync('src/lib/extra-guest-receipt.ts', 'utf8');
assert.ok(print.includes('await openReceiptPrintPreview(receipts, popup, compact)'));
assert.ok(print.includes("receipt_snapshot?.current_payment?.charge_kind !== 'extra_guest'"));
console.log('PASS: compact 58mm extra-guest HTML + A5 PDF scoped, original thermal history untouched');
