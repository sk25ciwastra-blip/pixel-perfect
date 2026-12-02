// Baturaden 25 Homestay — No6 dedicated Komisi source contract.
// Offline only; no Cloud ledger mutation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const s = fs.readFileSync('src/routes/keuangan.tsx','utf8');
let n = 0;
function pass(name, run){run();n++;console.log('PASS:',name);}
pass('Komisi has a dedicated navigation target',()=>{
  assert.ok(s.includes("['Komisi', Percent]"));
  assert.ok(s.includes("void navigate({ search: { view } })"), 'Komisi opens a focused URL view');
  assert.ok(s.includes('id="keuangan-komisi"'));
});
pass('Komisi panel includes selected session payment breakdown',()=>{
  assert.ok(s.includes('Rincian Komisi Sesi Kas'));
  assert.ok(s.includes('sessionPayments.map(payment =>'));
  assert.ok(s.includes('payment.commission_amount'));
  assert.ok(s.includes('nomorTrx(payment.transaction_id)'));
});
pass('backend aggregate session commission includes refund correction and a single final rounding',()=>{
  assert.ok(s.includes("rpc('read_finance_retro_commission'"));
  assert.ok(s.includes('data.payable_total'));
  assert.ok(s.includes('data.rounding_reduction'));
  assert.ok(s.includes('Komisi Awal'));
});
pass('Ringkasan Hari Ini remains separate from Komisi',()=>{
  assert.ok(s.includes("selectedSession && tab === 'Sesi Kas'"));
  assert.ok(!s.includes("tab === 'Komisi' || tab === 'Sesi Kas'"));
});
pass('commission panel is read-only',()=>{
  const start=s.indexOf('<section id="keuangan-komisi"');
  const end=s.indexOf("{tab === 'Pengeluaran' && <RiwayatPengeluaranKeuangan",start);
  const view=s.slice(start,end);
  assert.ok(view.length>500);
  assert.ok(!view.includes('await rpc('));
  assert.ok(!view.includes('onClick='));
});
console.log('B25 Komisi UAT source guard',n+'/'+n,'PASS');
