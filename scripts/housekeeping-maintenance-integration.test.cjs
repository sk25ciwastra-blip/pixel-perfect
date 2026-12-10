const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
function load(file, deps = {}) {
  const module = { exports: {} };
  const context = { module, exports: module.exports, require(name) {
    if (name in deps) return deps[name];
    throw Error('Unexpected dependency: '+name);
  }};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
  }).outputText,context);
  return module.exports;
}
const calendar = load('src/lib/maintenance-calendar.ts');
const policy = load('src/lib/housekeeping-linen-policy.ts');
const { deriveMaintenanceTasks } = load('src/lib/housekeeping-maintenance-tasks.ts',{
  './maintenance-calendar':calendar,
  './housekeeping-linen-policy':policy,
});
const room=(number,status='dirty')=>({id:'r'+number,room_number:number,
  room_type_id:'type',status,active:true});
const checkout=(number,date)=>({room_id:'r'+number,status:'check_out',started_at:null,checked_out_at:date});
const linen=(number,date)=>({room_id:'r'+number,work_type:'linen',location_code:number,
  performed_at:date,operational_date:date.slice(0,10),performed_by_name:'HK'});
const fan=(number,date)=>({...linen(number,date),work_type:'fan'});
function tasks(data={}) {
  return deriveMaintenanceTasks({
    rooms:data.rooms||[room('08')],
    roomTypeNames:{type:'Standard'},
    maintenance:data.maintenance||[],
    transactions:data.transactions||[],
    issues:data.issues||[],
    todayWib:data.todayWib||'2026-12-10',
    nowMs:data.nowMs||Date.parse('2026-12-10T10:00:00+07:00'),
  });
}
test('checkout linen is inspected inside checklist, not duplicated as a separate task',()=>{
  const a=tasks({transactions:[checkout('08','2026-12-10T08:00:00+07:00')],
    maintenance:[linen('08','2026-12-09T12:00:00+07:00')]});
  assert.equal(a.some(x=>x.workType==='linen'),false);
  const b=tasks({transactions:[checkout('08','2026-12-10T08:00:00+07:00'),
    checkout('08','2026-12-10T12:00:00+07:00')]});
  assert.equal(b.some(x=>x.workType==='linen'),false);
});
test('72h occupied linen appears as a blocked task only when it reaches the exact hour',()=>{
  const stay={room_id:'r08',status:'check_in',started_at:'2026-12-07T10:00:00+07:00',checked_out_at:null};
  const due=tasks({rooms:[room('08','occupied')],transactions:[stay]});
  const item=due.find(x=>x.workType==='linen');
  assert.equal(item.reason,'stay');assert.equal(item.blocked,true);
  const notDue=tasks({rooms:[room('08','occupied')],transactions:[stay],
    maintenance:[linen('08','2026-12-09T12:00:00+07:00')]});
  assert.equal(notDue.some(x=>x.workType==='linen'),false);
});
test('fan due at 14d, early cleaning issue, room occupancy guard and history unchanged',()=>{
  const interval=tasks({maintenance:[fan('08','2026-11-26T09:00:00+07:00')]});
  assert.equal(interval.find(x=>x.workType==='fan').reason,'scheduled');
  const newer=tasks({maintenance:[fan('08','2026-12-01T09:00:00+07:00')]});
  assert.equal(newer.some(x=>x.workType==='fan'),false);
  const early=tasks({maintenance:[fan('08','2026-12-01T09:00:00+07:00')],
    issues:[{room_id:'r08',category:'kebersihan',description:'Kipas berdebu',
      status:'DILAPORKAN',created_at:'2026-12-09T09:00:00+07:00'}]});
  assert.equal(early.find(x=>x.workType==='fan').reason,'early');
  const blocked=tasks({rooms:[room('08','occupied')],
    maintenance:[fan('08','2026-11-20T09:00:00+07:00')]});
  assert.equal(blocked.find(x=>x.workType==='fan').blocked,true);
});
test('all preapproved toilet intervals preserved and room 01 remains excluded',()=>{
  const all=tasks({rooms:[room('01'),room('08')]});
  assert.equal(all.filter(x=>x.workType==='toilet').length,7);
  assert.equal(all.filter(x=>x.workType==='toilet' &&
      x.locationCode.startsWith('Toilet Lantai 2')).length,2);
  assert.equal(all.filter(x=>x.roomId==='r01').length,0);
  assert.equal(all.some(x=>x.intervalDays===15),true);
});

test('new 72h atomic linen RPC, readback, protected READY guard and retired old proposal',()=>{
  const sql=fs.readFileSync('supabase/pending/20261210_housekeeping_sprei_72h_checklist_REVIEW_ONLY.sql','utf8');
  const old=fs.readFileSync('supabase/pending/20261210_hk_checkout_sprei_readiness_REVIEW_ONLY.sql','utf8');
  assert.match(old,/DEPRECATED/);
  assert.doesNotMatch(old,/CREATE\s+TRIGGER|CREATE\s+TABLE/i);
  for(const key of ['hk_linen_inspections','hk_linen_status',
    'complete_housekeeping_checklist_with_linen','hk_guard_ready_linen_72h',
    'hk_linen_inspection_status','needs_action','72 hours','still_clean','changed']) {
      assert.ok(sql.includes(key),'SQL missing '+key);
  }
  assert.match(sql,/current_cycle\.id/);
  assert.match(sql,/all_passed/);
  assert.match(sql,/public\.record_housekeeping_maintenance/);
  assert.match(sql,/public\.complete_housekeeping_checklist/);
  assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.hk_linen_status/);
  assert.match(sql,/REVOKE ALL ON FUNCTION public\.hk_linen_status/);
  assert.doesNotMatch(sql,/SELECT t\.\*/);
});
