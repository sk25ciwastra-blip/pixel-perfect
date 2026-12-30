// Pure HTML/CSS checks only: no SDK, RPC, Cloud, print request or real printer.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync('src/lib/receipt-print.ts', 'utf8');
const rateContext={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/year-end-pricing.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,rateContext);
const context = { exports: {}, require(name) {
  if (name === './year-end-pricing') return rateContext.exports;
  if (name === '../assets/receipt-thermal-logo-monochrome.png?inline') return {
    default: 'data:image/png;base64,' + fs.readFileSync('src/assets/receipt-thermal-logo-monochrome.png').toString('base64'),
  };
  if (name === '@/lib/data-live') return { rpc() { throw Error('Unexpected RPC'); } };
  if (name === '@/lib/feature-flags') return { featureFlags: { receipt58mm: false } };
  if (name === '@/integrations/supabase/client') return { supabase: { from() { throw Error('Unexpected Cloud read'); } } };
  throw Error(`Unexpected import ${name}`);
} };
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
} }).outputText, context);
const { receiptHtml, masterReceiptHtml, openReceiptPrintPreview, printReceiptSelfTest } = context.exports;
const format = value => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value);
function fixture(type = 'WALK_IN', kind = 'FINAL_PAYMENT') {
  const deposit = kind === 'DEPOSIT';
  return { print_request_id: 'isolated-request', print_no: 1, copy_label: '', status: 'READY',
    template_snapshot: { language: 'en', paper_width_mm: 58,
      blocks: ['header', 'transaction_details', 'description', 'payment_history', 'current_payment', 'totals', 'footer'].map(key => ({ key })),
      header: { title: 'Fixture Homestay', address: 'Fixture address', city: 'Fixture city', whatsapp: 'Fixture contact' },
      footer: { thank_you: type === 'BOOKING' ? 'Thank you for booking' : 'Thank you for your visit' } },
    receipt_snapshot: { transaction_type: type, registration_number: 'FIXTURE-REG', payment_reference: 'fixture-payment-id',
      served_by: { name: 'Fixture operator' }, room: { number: '03', type: 'Fixture room' }, package: 'Paket 2 Jam',
      scheduled_check_in: '2026-11-12T10:00:00+07:00', scheduled_check_out: '2026-11-12T12:00:00+07:00',
      actual_check_in: '2026-11-12T10:03:00+07:00', actual_check_out: '2026-11-12T12:03:00+07:00',
      total_bill: 130000, extra_guest_charge: 50000, extra_guest_count: 1,
      total_paid: deposit ? 52000 : 130000, outstanding_balance: deposit ? 78000 : 0,
      payment_status: deposit ? 'BALANCE DUE' : 'PAID IN FULL',
      current_payment: { kind, amount: deposit ? 52000 : 130000, method: 'QRIS', created_at: 'fixture-current-time' }, payment_history: [] } };
}
function makePrintPopup(heights = [378], { probeWidth = 378 } = {}) {
  let output = '', dynamicCss = '', prints = 0, measurements = 0, decoded = 0;
  const articles = [];
  const popup = {
    closed: false,
    document: {
      images: [{ complete: true, async decode() { decoded++; } }],
      fonts: { ready: Promise.resolve() },
      write(html) {
        output += html;
        const count = (html.match(/<article class="receipt">/g) || []).length;
        articles.length = 0;
        for (let index = 0; index < count; index++) articles.push({
          style: { page: '', values: {}, setProperty(name, value) { this.values[name] = value; } },
          getBoundingClientRect() { measurements++; return { height: heights[index] }; },
        });
      },
      close() {},
      querySelectorAll(selector) { assert.equal(selector, 'article.receipt'); return articles; },
      createElement(tag) {
        if (tag === 'style') return { textContent: '' };
        assert.equal(tag, 'div');
        return { style: { cssText: '' }, getBoundingClientRect: () => ({ width: probeWidth }), remove() {} };
      },
      head: { appendChild(node) { dynamicCss += node.textContent; } },
      body: { appendChild() {} },
    },
    requestAnimationFrame(callback) { callback(0); return 1; },
    focus() {}, print() { prints++; }, close() { this.closed = true; },
  };
  return { popup, articles,
    get output() { return output; }, get dynamicCss() { return dynamicCss; },
    get prints() { return prints; }, get measurements() { return measurements; }, get decoded() { return decoded; } };
}
function columns(html) {
  assert.equal((html.match(/class="thermal-logo"/g) || []).length, 1);
  assert.match(html, /src="data:image\/png;base64,/);
  assert.match(html, /alt="Baturaden 25 Homestay — DAILY &amp; WEEKLY"/);
  assert.match(html, /width="1239" height="496" loading="eager" decoding="sync"/);
  assert.match(html, /<table class="description">/);
  assert.match(html, /<th scope="col">DESCRIPTION<\/th><th scope="col">PACKAGE<\/th><th scope="col">AMOUNT<\/th>/);
  assert.match(html, /<td>Room 03<small>Fixture room<\/small><\/td><td>Paket 2 Jam<\/td>/);
  assert.ok(html.includes(`<td class="amount">${format(80000)}</td>`));
  assert.ok(html.includes(`<td class="amount">${format(50000)}</td>`));
  assert.match(html, /Receipt Reference/); assert.match(html, /fixture-payment-id/);
  assert.match(html, /FIXTURE-REG/); assert.match(html, /Fixture operator/);
  assert.equal((html.match(/<article class="receipt">/g) || []).length, 1);
}
test('A WALK-IN full payment: actual times, three columns, Grand Total, strong paid status and footer', () => {
  const data = fixture(), html = receiptHtml(data); columns(html);
  assert.match(html, /Actual Check-in/); assert.match(html, /Estimated Check-out/);
  assert.ok(html.includes(data.receipt_snapshot.actual_check_in));
  assert.doesNotMatch(html, /Scheduled Check-in|PAYMENT HISTORY/);
  assert.match(html, /Grand Total/); assert.match(html, /<div class="payment-status"><strong>PAID IN FULL<\/strong>/);
  assert.match(html, /<footer>.*<strong>Thank you for your visit<\/strong>/);
  assert.match(html, /Payment Method/); assert.match(html, /QRIS/);
});
test('B BOOKING deposit: schedule, charge/deposit/balance, unpaid emphasis and original status', () => {
  const data = fixture('BOOKING', 'DEPOSIT'), html = receiptHtml(data); columns(html);
  assert.match(html, /Scheduled Check-in/); assert.match(html, /Scheduled Check-out/);
  assert.ok(html.includes(data.receipt_snapshot.scheduled_check_out));
  assert.doesNotMatch(html, /Actual Check-in|PAYMENT HISTORY|Grand Total/);
  assert.match(html, /Total Charge/); assert.match(html, /Deposit Paid/); assert.match(html, /Outstanding Balance/);
  assert.ok(html.includes(format(52000))); assert.ok(html.includes(format(78000)));
  assert.match(html, /<strong>NOT PAID IN FULL<\/strong><small>Payment Status: BALANCE DUE/);
  assert.match(html, /Thank you for booking/);
});
test('C BOOKING settlement: prior history separated from current payment, snapshot totals unchanged', () => {
  const data = fixture('BOOKING');
  data.receipt_snapshot.current_payment.amount = 78000;
  data.receipt_snapshot.payment_history = [{ kind: 'dp', amount: 52000, method: 'Cash', created_at: 'fixture-prior-time' }];
  const original = JSON.stringify(data), html = receiptHtml(data); columns(html);
  const history = html.indexOf('<h2>PAYMENT HISTORY</h2>'), current = html.indexOf('<h2>CURRENT PAYMENT</h2>');
  assert.ok(history >= 0 && current > history);
  assert.ok(html.slice(history, current).includes(format(52000)));
  assert.ok(!html.slice(history, current).includes(format(78000)));
  assert.ok(html.slice(current).includes(format(78000)));
  assert.match(html, /Final Payment/); assert.match(html, /Total Paid/);
  assert.match(html, /<strong>PAID IN FULL<\/strong>/);
  assert.equal(JSON.stringify(data), original);
});
test('escape untrusted fields, retain copy numbering, avoid fabricated logo or unknown paid status', () => {
  const data = fixture('BOOKING'); data.print_no = 3; data.copy_label = '<img src=x onerror=alert(1)>';
  data.template_snapshot.header.title = '<script>alert("x")</script>';
  data.receipt_snapshot.room.type = '<svg onload=alert(1)>';
  data.receipt_snapshot.package = '"<&\'';
  data.receipt_snapshot.current_payment.method = '<img src=x>';
  data.receipt_snapshot.payment_status = '<unknown>';
  data.template_snapshot.footer.thank_you = '<b>untrusted</b>';
  const html = receiptHtml(data);
  assert.equal((html.match(/<img /g) || []).length, 1); // Only the trusted local logo.
  assert.doesNotMatch(html.replace(/<img class="thermal-logo"[^>]*>/g, ''), /<script|<img|<svg|<b>untrusted/);
  assert.match(html, /&lt;script&gt;/); assert.match(html, /&quot;&lt;&amp;&#39;/);
  assert.match(html, /SALINAN 2\/COPY 2/); assert.match(html, /Printed request #3/);
  assert.match(html, /<strong>&lt;unknown&gt;<\/strong>/);
  assert.doesNotMatch(html, /<strong>PAID IN FULL<\/strong>/);
  data.print_no = 1; assert.doesNotMatch(receiptHtml(data), /class="copy"/);
});
test('POS58L multi receipt uses explicit named page lengths, 58mm roll and 48mm safe area', async () => {
  const p = makePrintPopup([378, 756, 1134]);
  await openReceiptPrintPreview([fixture(), fixture('BOOKING', 'DEPOSIT'), fixture('BOOKING')], p.popup);
  const output = p.output + p.dynamicCss;
  assert.doesNotMatch(output, /@page\{size:auto|size:58mm auto|width:53mm/);
  assert.match(output, /html,body\{width:58mm;max-width:58mm;min-width:58mm\}/);
  assert.match(output, /\.receipt\{width:48mm;max-width:48mm;margin:0 auto;padding:2mm 1mm 3mm/);
  assert.match(output, /table-layout:fixed/);
  assert.match(output, /border-bottom:1px dashed #000/); assert.match(output, /\.payment-status strong\{[^}]*font-size:14px/);
  assert.doesNotMatch(output, /page-break-after:always/);
  assert.match(output, /break-after:auto;page-break-after:auto/);
  assert.match(p.dynamicCss, /@page ticket_0\{size:58mm 103.5mm;margin:0\}/);
  assert.match(p.dynamicCss, /@page ticket_1\{size:58mm 203.5mm;margin:0\}/);
  assert.match(p.dynamicCss, /@page ticket_2\{size:58mm 303.5mm;margin:0\}/);
  assert.equal((p.dynamicCss.match(/@page ticket_/g) || []).length, 3);
  assert.deepEqual(p.articles.map(article => article.style.page), ['ticket_0', 'ticket_1', 'ticket_2']);
  assert.ok(p.articles.every(article => article.style.values['break-after'] === 'auto' && article.style.values['page-break-after'] === 'auto'));
  assert.equal((p.output.match(/<article class="receipt">/g) || []).length, 3);
  assert.equal(p.prints, 1); assert.equal(p.measurements, 3); assert.equal(p.decoded, 1);
});
test('single receipt has exactly one measured page and no forced blank last page', async () => {
  const p = makePrintPopup([378]);
  await openReceiptPrintPreview([fixture()], p.popup);
  assert.equal(p.dynamicCss, '@media print{@page ticket_0{size:58mm 103.5mm;margin:0}}');
  assert.doesNotMatch(p.dynamicCss, /ticket_1/);
  assert.doesNotMatch(p.output + p.dynamicCss, /page-break-after:always|break-after:page/);
  assert.equal(p.prints, 1);
});
test('invalid or excessive measurements use bounded explicit fallbacks', async () => {
  const invalid = makePrintPopup([Number.NaN], { probeWidth: 0 });
  await openReceiptPrintPreview([fixture()], invalid.popup);
  assert.match(invalid.dynamicCss, /@page ticket_0\{size:58mm 200mm;margin:0\}/);
  const excessive = makePrintPopup([Number.MAX_SAFE_INTEGER]);
  await openReceiptPrintPreview([fixture()], excessive.popup);
  assert.match(excessive.dynamicCss, /@page ticket_0\{size:58mm 1000mm;margin:0\}/);
});
test('preview awaits logo decode and fonts before layout measurement and print', async () => {
  const p = makePrintPopup();
  let releaseDecode, releaseFonts;
  p.popup.document.images = [{ complete: true, decode: () => new Promise(resolve => { releaseDecode = resolve; }) }];
  p.popup.document.fonts = { ready: new Promise(resolve => { releaseFonts = resolve; }) };
  const pending = openReceiptPrintPreview([fixture()], p.popup);
  await new Promise(setImmediate);
  assert.equal(p.measurements, 0); assert.equal(p.prints, 0);
  releaseDecode(); await new Promise(setImmediate);
  assert.equal(p.measurements, 0); assert.equal(p.prints, 0);
  releaseFonts(); await pending;
  assert.equal(p.measurements, 1); assert.equal(p.prints, 1);
});
test('a popup closed while assets load is never printed', async () => {
  const p = makePrintPopup();
  let releaseDecode;
  p.popup.document.images = [{ complete: true, decode: () => new Promise(resolve => { releaseDecode = resolve; }) }];
  const pending = openReceiptPrintPreview([fixture()], p.popup);
  p.popup.closed = true; releaseDecode();
  await assert.rejects(pending, /closed/);
  assert.equal(p.measurements, 0); assert.equal(p.prints, 0);
});
test('existing template validation and optional history block remain intact', () => {
  const data = fixture(); data.template_snapshot.language = 'id';
  assert.throws(() => receiptHtml(data), /English and 58 mm/);
  data.template_snapshot.language = 'en'; data.template_snapshot.paper_width_mm = 80;
  assert.throws(() => receiptHtml(data), /English and 58 mm/);
  data.template_snapshot.paper_width_mm = 58;
  data.template_snapshot.blocks = data.template_snapshot.blocks.filter(block => block.key !== 'payment_history');
  assert.doesNotThrow(() => receiptHtml(data));
  data.template_snapshot.blocks.pop(); assert.throws(() => receiptHtml(data), /incomplete or invalid/);
});

test('thermal logo is bounded inside printable header without new page rules or external image requests', async () => {
  const p = makePrintPopup();
  await openReceiptPrintPreview([fixture()], p.popup);
  const output = p.output;
  assert.match(output, /\.thermal-logo\{display:block;width:40mm;max-width:100%;height:auto;max-height:21mm;object-fit:contain/);
  assert.match(output, /margin:0 auto 1mm;break-inside:avoid/);
  assert.match(output, /padding:2mm 1mm 3mm/); // 46mm inner width fits the 40mm approved logo.
  assert.ok(40 * 496 / 1239 < 21);
  assert.equal((output.match(/<img /g) || []).length, 1);
  assert.doesNotMatch(output, /<img[^>]+src="https?:/);
  assert.match(output, /break-after:auto;page-break-after:auto/);
  const bytes = fs.readFileSync('src/assets/receipt-thermal-logo-monochrome.png');
  assert.equal(bytes.readUInt32BE(16), 1239); assert.equal(bytes.readUInt32BE(20), 496);
  assert.equal(bytes[24], 1); assert.equal(bytes[25], 0); // True 1-bit grayscale PNG.
  // Runtime usage must stay confined to the thermal renderer.
  assert.doesNotMatch(fs.readFileSync('src/lib/payment-confirmation-pdf.ts', 'utf8'), /receipt-thermal-logo/);
});

for(const [variant,type,kind] of [['WALK-IN paid','WALK_IN','FINAL_PAYMENT'],['BOOKING deposit','BOOKING','DEPOSIT'],['BOOKING settlement','BOOKING','FINAL_PAYMENT'],['BOOKING full','BOOKING','FINAL_PAYMENT']]){
  test('approved master thermal: '+variant,async()=>{
    const data=fixture(type,kind);data.template_snapshot.header.whatsapp='0811669505';
    if(variant==='BOOKING settlement'){data.receipt_snapshot.current_payment.amount=78000;data.receipt_snapshot.payment_history=[{kind:'dp',amount:52000,method:'Cash',created_at:'2026-11-12T08:00:00+07:00'}];}
    data.receipt_snapshot.current_payment.created_at='2026-11-12T10:00:00+07:00';
    const before=JSON.stringify(data),p=makePrintPopup();
    await openReceiptPrintPreview([data],p.popup);
    const html=p.output;
    assert.equal(JSON.stringify(data),before);
    assert.match(html,/<div class="master-ticket">/);
    assert.match(html,/<h2 class="master-bar">DETAIL PEMBAYARAN<\/h2>/);
    assert.doesNotMatch(html,/CATATAN &amp; KETENTUAN|Ciwastra - Kota Bandung/);
    assert.match(html,/<header>.*<div class="master-address">Jl\. Baturaden Raya No\. 25<\/div>.*<\/header>/);
    assert.match(html,/\.master-trx\{[^}]*font-family:\x27Courier New\x27,monospace[^}]*font-size:11px/);
    assert.match(html,/\.master-issued\{[^}]*font-size:8\.5px/);
    assert.match(html,/\.master-ticket footer\{border-top:2px solid #000/);
    assert.match(html,/<footer>.*<br><em>Kritik &amp; Saran:<\/em><br><em>hello@baturaden25\.com<\/em>/);
    assert.match(html,/<div class="master-trx">[^<]+<\/div><div class="master-issued">Kamis, 12\/11\/2026 10\.00 WIB<\/div><hr class="master-id-divider">/);
    assert.match(html,/\.master-id-divider\{border:0;border-top:2px solid #000\}/);
    assert.doesNotMatch(html,/Ref: |WhatsApp \+62811669805/);
    assert.match(html,/<div class="master-meta">Print #\d+<\/div>/);
    assert.match(html,/hello@baturaden25\.com/);
    assert.doesNotMatch(html,/0811669505|Permintaan Tamu|Batas Check-out/);
    if(type==='WALK_IN'){
      assert.match(html,/<div class="master-time master-room"><b>No\. Kamar<\/b><strong>03<\/strong><\/div>/);
      assert.doesNotMatch(html,/<b>Check-in<\/b>/);
      assert.equal((html.match(/No\. Kamar/g)||[]).length,1);
      assert.match(html,/\.master-room strong\{font-size:24px/);
    }else assert.match(html,/Check-in/);
    assert.match(html,/Check-out/);
    assert.match(html,kind==='DEPOSIT'?/DOWN PAYMENT/:/PAID IN FULL/);
    if(variant==='BOOKING settlement'){assert.match(html,/PELUNASAN BOOKING/);assert.match(html,/Rp52\.000/);assert.match(html,/Rp78\.000/);assert.match(html,/DIBAYAR SAAT INI/);}
  });
}
test('all charge types display only selected payment, never whole room bill',()=>{
 for(const kind of ['extra_guest','room_transfer','extend','overtime']){
   const d=fixture();d.receipt_snapshot.current_payment.charge_kind=kind;d.receipt_snapshot.current_payment.amount=50000;
   const html=masterReceiptHtml(d);
   assert.match(html,/Rp50\.000/);assert.doesNotMatch(html,/Rp130\.000/);
   assert.match(html,/RECEIVED/);assert.doesNotMatch(html,/PAYMENT RECEIVED|bukan pelunasan seluruh tagihan|Status pembayaran hanya untuk biaya tambahan|CATATAN &amp; KETENTUAN/);
   assert.match(html,/<header>.*Jl\. Baturaden Raya No\. 25.*<\/header>/);
   assert.match(html,/<footer>.*<em>Kritik &amp; Saran:<\/em><br><em>hello@baturaden25\.com<\/em>/);
   assert.doesNotMatch(html,/Ref: |WhatsApp \+62811669805/);
   assert.match(html,/<div class="master-issued">[^<]+<\/div><hr class="master-id-divider">/);
   assert.match(html,/<div class="master-meta">Print #\d+<\/div>/);
 }
});
test('overtime time columns use short matching labels and preserve exact timestamps',()=>{
  const d=fixture();
  d.receipt_snapshot.current_payment.charge_kind='overtime';
  d.receipt_snapshot.current_payment.amount=50000;
  d.receipt_snapshot.current_payment.created_at='2026-11-12T12:24:00+07:00';
  const original=JSON.stringify(d);
  const html=masterReceiptHtml(d);
  assert.match(html,/<div class="master-times"><div class="master-time"><b>Check-out<\/b><small>Kamis, 12\/11\/2026<\/small><strong>12\.00 WIB<\/strong><\/div><div class="master-time"><b>Overtime<\/b><small>Kamis, 12\/11\/2026<\/small><strong>12\.24 WIB<\/strong><\/div><\/div>/);
  assert.doesNotMatch(html,/Waktu Overtime/);
  assert.equal(JSON.stringify(d),original);
});
test('historical supplement fields share three detail rows without inventing old deadlines or guest counts',()=>{
  for(const kind of ['extra_guest','room_transfer','extend','overtime']){
    const d=fixture();
    d.receipt_snapshot.guest_count=3;
    d.receipt_snapshot.current_payment.charge_kind=kind;
    d.receipt_snapshot.current_payment.amount=50000;
    d.receipt_snapshot.current_payment.created_at='2026-11-12T12:24:00+07:00';
    const html=masterReceiptHtml(d);
    const info=html.split('<hr class="master-id-divider">')[1].split('<div class="master-times">')[0];
    assert.equal((info.match(/class="row"/g)||[]).length,6);
    if(kind==='extra_guest')assert.match(info,/Jumlah tamu sekarang[^]*3 Orang/);
    if(kind==='extend'){
      assert.match(html,/<div class="master-times"><div class="master-time"><b>Check-out<\/b><small>Kamis, 12\/11\/2026<\/small><strong>12\.00 WIB<\/strong><\/div><div class="master-time"><b>Extend<\/b><small>Kamis, 12\/11\/2026<\/small><strong>12\.24 WIB<\/strong><\/div><\/div>/);
      assert.doesNotMatch(html,/Check-out Lama|Check-out Baru/);
    }
    if(kind==='room_transfer')assert.match(info,/Paket[^]*Kamar asal[^]*Kamar tujuan/);
  }
});
test('refunds stay reconciled, no false paid mark',()=>{
 const d=fixture();Object.assign(d.receipt_snapshot,{refund_total:30000,outstanding_balance:30000,payment_status:'BALANCE DUE',total_paid:130000,total_paid_basis:'gross'});
 const html=masterReceiptHtml(d);assert.match(html,/Rp100\.000/);assert.match(html,/Rp30\.000/);assert.doesNotMatch(html,/>PAID IN FULL</);
 d.receipt_snapshot.outstanding_balance=1;assert.throws(()=>masterReceiptHtml(d),/snapshot tidak cocok/);
});
test('Owner self-test prints clearly DEMO-labelled 58mm receipt without any RPC or cloud data', async () => {
  const p = makePrintPopup();
  let opened = 0;
  context.window = {
    open(_url, target) {
      assert.equal(target, '_blank');
      opened++;
      return p.popup;
    },
  };
  await printReceiptSelfTest();
  assert.equal(opened, 1);
  assert.equal(p.prints, 1);
  assert.match(p.output, /TEST PRINT · DEMO/);
  assert.match(p.output, /NOT A VALID RECEIPT/);
  assert.match(p.output, /TEST-PRINT-001/);
  assert.match(p.output, /Baturaden 25 Homestay/);
  assert.match(p.dynamicCss, /@page ticket_0\{size:58mm 103.5mm;margin:0\}/);
  assert.match(p.output, /\.receipt\{width:48mm;max-width:48mm/);
  assert.doesNotMatch(p.output, /SALINAN 1|COPY 1/);
});
test('real receipt snapshots never show the self-test disclaimer', () => {
  const actual = receiptHtml(fixture());
  assert.doesNotMatch(actual, /TEST PRINT · DEMO|NOT A VALID RECEIPT/);
  const demo = fixture();
  demo.receipt_snapshot.is_test_print = true;
  assert.match(receiptHtml(demo), /TEST PRINT · DEMO/);
});

test('ExtraGuest, Pindah Kamar and Extend are separate rows, not hidden in room base', () => {
  const data=fixture();
  Object.assign(data.receipt_snapshot, {
    total_bill:315000,total_paid:315000,outstanding_balance:0,
    extra_guest_charge:100000,extra_guest_count:2,
    room_transfer_charge:65000,extend_charge:30000,overtime_charge:0,
    current_payment:{kind:'FINAL_PAYMENT',charge_kind:'room_transfer',
      amount:65000,method:'QRIS',created_at:'fixture-current-time'},
  });
  const html=receiptHtml(data);
  for(const name of ['Extra Guest','Pindah Kamar','Extend','PAID IN FULL']) assert.ok(html.includes(name));
  for(const price of [120000,100000,65000,30000,315000]) assert.ok(html.includes(format(price)));
  assert.match(html, /Pindah Kamar · QRIS/);
  assert.equal((html.match(/<tr><td>Room /g)||[]).length,1,'single room/base line');
});
test('receipt renderer refuses negative or non-integer base after charge breakdown', () => {
  const data=fixture();
  data.receipt_snapshot.room_transfer_charge=90000;
  assert.throws(()=>receiptHtml(data),/Snapshot rincian tagihan struk tidak konsisten/);
  data.receipt_snapshot.room_transfer_charge=-1;
  assert.throws(()=>receiptHtml(data),/Snapshot rincian tagihan struk tidak konsisten/);
});

test('overtime receipt reports recorded Rp70k or Rp50k without guessing historical hours',()=>{
  for(const rate of [50000,70000]){
    const d=fixture();
    d.receipt_snapshot.current_payment.charge_kind='overtime';
    d.receipt_snapshot.current_payment.amount=rate;
    d.receipt_snapshot.current_payment.created_at='2027-01-01T12:24:00+07:00';
    const summary={kind:'overtime',newDeadline:'2027-01-01T12:00:00+07:00',chargeTotal:rate,paymentCount:1,billedHours:1};
    const html=masterReceiptHtml(d,summary);
    assert.match(html,/Overtime tertagih[^]*1 Jam/);
    assert.match(html,new RegExp('Tarif per jam[^]*Rp'+(rate/1000)+'\\.000'));
  }
});
