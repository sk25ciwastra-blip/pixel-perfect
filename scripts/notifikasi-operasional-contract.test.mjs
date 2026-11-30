import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const code=readFileSync(new URL('../src/lib/notifikasi-operasional-events.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {projectOperationalNotices}=await import('data:text/javascript,'+encodeURIComponent(compiled));
const now=Date.parse('2026-11-30T12:30:00Z');
const stay=(id,extra={})=>({
  id,transaction_number:'BTRDTRX-000040',status:'check_in',
  created_at:'2026-11-30T10:00:00Z',started_at:'2026-11-30T10:15:00Z',
  ends_at:'2026-11-30T12:30:00Z',scheduled_check_in:null,checked_out_at:null,
  ...extra,
});
const sources={
 transactions:[stay('t1'),stay('b1',{status:'booking',started_at:null,
   scheduled_check_in:'2026-11-30T12:50:00Z',ends_at:null})],
 payments:[
  {id:'p1',transaction_id:'t1',charge_event_id:'c1',created_at:'2026-11-30T12:20:00Z',kind:'payment',amount:10000},
  {id:'p2',transaction_id:'t1',charge_event_id:'c1',created_at:'2026-11-30T12:20:01Z',kind:'payment',amount:5000},
  {id:'p3',transaction_id:'t1',charge_event_id:'c2',created_at:'2026-11-30T12:21:00Z',kind:'payment',amount:10000},
  {id:'p4',transaction_id:'t1',charge_event_id:'c3',created_at:'2026-11-30T12:22:00Z',kind:'payment',amount:10000},
  {id:'p5',transaction_id:'t1',charge_event_id:null,idempotency_key:'two-method-action',
    created_at:'2026-11-30T12:23:00Z',kind:'down_payment',amount:6000},
  {id:'p6',transaction_id:'t1',charge_event_id:null,idempotency_key:'two-method-action',
    created_at:'2026-11-30T12:23:01Z',kind:'down_payment',amount:4000},
 ],
 charges:[{id:'c1',kind:'extend',transaction_id:'t1',amount:15000},
  {id:'c2',kind:'extend',transaction_id:'t1',amount:10000},
  {id:'c3',kind:'overtime',transaction_id:'t1',amount:10000}],
 expenses:[{id:'e1',expense_number:'EXP-1',category:'OPEX',created_at:'2026-11-30T12:22:00Z',amount:12000}],
 refunds:[{id:'r1',transaction_id:'t1',created_at:'2026-11-30T12:23:00Z',amount:6000}],
 sessions:[{id:'s1',opened_by:'actorA',status:'CLOSED',closed_at:'2026-11-30T12:24:00Z'}],
 allocations:[{id:'a1',session_id:'s1',allocation_type:'DIBAWA',amount:20000,created_at:'2026-11-30T12:25:00Z'},
 {id:'a2',session_id:'s1',allocation_type:'SETOR',amount:13000,created_at:'2026-11-30T12:25:00Z'}],
 deposits:[{id:'d1',session_id:'s1',amount:13000,status:'DITERIMA',created_at:'2026-11-30T12:26:00Z',confirmed_at:'2026-11-30T12:27:00Z'}],
 handoffs:[{id:'h1',status:'SELESAI',created_at:'2026-11-30T12:26:00Z',confirmed_at:'2026-11-30T12:28:00Z'}],
 housekeeping:[{id:'hk1',room_id:'room1',to_status:'dirty',action:'checkout',created_at:'2026-11-30T12:29:00Z'}],
 employees:[{user_id:'actorA',name:'Karyawan A'}],
};
const own=projectOperationalNotices(sources,now,'owner');
const kinds=own.map(e=>e.id);
assert.equal(kinds.filter(x=>x.startsWith('payment-charge:')).length,3,'Two extends and one overtime, split payment deduped');
assert.ok(kinds.includes('payment-charge:c1')&&kinds.includes('payment-charge:c2')&&kinds.includes('payment-charge:c3'));
assert.equal(kinds.filter(x=>x==='payment:two-method-action').length,1,
  'Combined methods on one idempotent payment action yield one notification');
assert.ok(kinds.includes('expense:e1')&&kinds.includes('refund:r1'));
assert.ok(kinds.includes('closing:s1')&&kinds.includes('allocation:a1')&&kinds.includes('allocation:a2'));
assert.ok(kinds.includes('deposit:d1')&&kinds.includes('deposit-confirmed:d1')&&kinds.includes('handoff:h1'));
assert.ok(kinds.some(x=>x.startsWith('booking30:b1')));
assert.ok(kinds.some(x=>x.startsWith('checkoutend:t1')));
assert.ok(kinds.includes('housekeeping:hk1'));
assert.ok(own.find(x=>x.id==='closing:s1').body.includes('Karyawan A'));
assert.ok(own.find(x=>x.id==='allocation:a1').body.includes('Karyawan A'));
assert.ok(own.find(x=>x.id==='deposit:d1').body.includes('Karyawan A'));
assert.equal(own.find(x=>x.id==='deposit-confirmed:d1').title,'Setoran Diterima Owner');
assert.ok(!own.find(x=>x.id==='deposit:d1').body.includes('Menunggu konfirmasi'),
 'Old submission record must not claim pending after approval');
const refused=projectOperationalNotices({
  ...sources, deposits:[{...sources.deposits[0],status:'DITOLAK'}],
},now,'owner');
assert.ok(refused.some(x=>x.id.startsWith('deposit-not-received:d1:DITOLAK')));
assert.ok(!refused.some(x=>x.id==='deposit-confirmed:d1'),
 'Rejected deposit must never be presented as received');
const notReceived=projectOperationalNotices({
  ...sources, deposits:[{...sources.deposits[0],status:'BELUM_DITERIMA'}],
},now,'owner');
assert.ok(notReceived.some(x=>x.title==='Setoran Belum Diterima'));
const awaiting=projectOperationalNotices({
  ...sources, deposits:[{...sources.deposits[0],status:'MENUNGGU_KONFIRMASI_OWNER',confirmed_at:null}],
},now,'owner');
assert.ok(!awaiting.some(x=>x.id==='deposit-confirmed:d1'));
assert.ok(!kinds.includes('graceend:t1:')); // not yet expired
const cancelled=projectOperationalNotices({...sources,transactions:[
  stay('t1',{status:'cancelled',updated_at:'2026-11-30T12:28:00Z'})
]},now,'owner').map(x=>x.id);
assert.ok(cancelled.includes('cancelled:t1'));
const receptionist=projectOperationalNotices(sources,now,'receptionist').map(x=>x.id);
assert.ok(receptionist.includes('payment-charge:c1'));
for(const hidden of ['expense:e1','refund:r1','closing:s1','allocation:a1','deposit:d1','housekeeping:hk1']) {
 assert.ok(!receptionist.includes(hidden),hidden+' must not leak to receptionist');
}
const hk=projectOperationalNotices(sources,now,'housekeeping').map(x=>x.id);
assert.deepEqual(hk,['housekeeping:hk1']);
const later=projectOperationalNotices({...sources,transactions:[stay('t1',{ends_at:'2026-11-30T12:30:00Z'})]},now+16*60_000,'owner');
assert.ok(later.some(x=>x.id.startsWith('graceend:t1')));
assert.ok(!later.some(x=>x.id.startsWith('checkoutend:t1')));
const afterCheckout=projectOperationalNotices({...sources,transactions:[stay('t1',{checked_out_at:'2026-11-30T12:29:00Z'})]},now+16*60_000,'owner');
assert.ok(!afterCheckout.some(x=>x.id.startsWith('graceend:t1')));
const extended=projectOperationalNotices({...sources,transactions:[stay('t1',{ends_at:'2026-11-30T13:30:00Z'})]},now+16*60_000,'owner');
assert.ok(!extended.some(x=>x.id.startsWith('graceend:t1')));
const frame=readFileSync(new URL('../src/components/kerangka.tsx',import.meta.url),'utf8');
const root=readFileSync(new URL('../src/routes/__root.tsx',import.meta.url),'utf8');
const sw=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
const ui=readFileSync(new URL('../src/components/notifikasi-operasional.tsx',import.meta.url),'utf8');
assert.ok(frame.includes('<LoncengNotifikasi />'));
assert.ok(root.includes('<OperationalNotificationProvider>'));
assert.ok(ui.includes('Notification.requestPermission()'));
assert.ok(ui.includes('deliveredKey(uid)'));
assert.ok(sw.includes('self.addEventListener("push"'));
assert.ok(sw.includes('self.addEventListener("notificationclick"'));
assert.ok(sw.includes('ALLOWED_NOTICE_PATHS'));
assert.ok(sw.includes('request.mode !== "navigate"'), 'Offline-only navigation cache guard stays');
console.log('PASS notification: Extend split method, overtime, expense, closing, deposits, timing, role safety and service-worker hooks');
