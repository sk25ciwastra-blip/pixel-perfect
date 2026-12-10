// Only the WIB rollover change: virtual time/events and isolated component dependencies.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
function load(file, mocks = {}, globals = {}) {
  const context = { exports: {}, require(name) {
    if (name in mocks) return mocks[name];
    if (name === 'react/jsx-runtime') return require(name);
    throw Error('Unexpected dependency: ' + name);
  }, ...globals };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText, context);
  return context.exports;
}
const calendar = load('src/lib/maintenance-calendar.ts');
function target() {
  const listeners = new Map();
  return { visibilityState: 'visible',
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type,new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    emit(type) { for (const fn of [...(listeners.get(type) ?? [])]) fn(); },
    count() { return [...listeners.values()].reduce((sum,set)=>sum+set.size,0); } };
}
function clock(start) {
  let now=Date.parse(start),id=0;
  const timers=new Map(), window=target(), document=target();
  const env={now:()=>now,setTimer:(fn,delay)=>{timers.set(++id,{fn,at:now+delay});return id;},
    clearTimer:id=>timers.delete(id),window,document};
  return { env,timers,window,document,now:()=>now,
    move(iso,flush=true) { now=Date.parse(iso); if(flush) { let guard=0;
      while([...timers.values()].some(t=>t.at<=now)) { if(++guard>5)throw Error('timer spin');
        const [key,timer]=[...timers].find(([,t])=>t.at<=now);timers.delete(key);timer.fn(); }
    } } };
}
test('WIB 23:59 -> 00:00 updates once and observes the two-calendar-day linen boundary', () => {
  const c=clock('2026-11-13T23:59:00+07:00'),days=[];
  const stop=calendar.watchWibCalendar(day=>days.push(day),c.env);
  assert.deepEqual(days,['2026-11-13']);
  assert.equal(calendar.maintenanceIsDue('2026-11-12',2,days.at(-1)),false);
  c.move('2026-11-14T00:00:00+07:00');
  assert.deepEqual(days,['2026-11-13','2026-11-14']);
  assert.equal(calendar.maintenanceIsDue('2026-11-12',2,days.at(-1)),true);
  assert.equal(calendar.maintenanceIsDue('2026-11-13',2,days.at(-1)),false);
  assert.equal(c.timers.size,1);stop();assert.equal(c.timers.size,0);
});
test('focus/visibility/pageshow recover from throttled timers and multi-day sleep without duplicate date updates', () => {
  const c=clock('2026-11-13T21:00:00+07:00'),days=[];
  const stop=calendar.watchWibCalendar(day=>days.push(day),c.env);
  c.document.visibilityState='hidden';c.move('2026-11-14T08:00:00+07:00',false);
  c.document.emit('visibilitychange');assert.equal(days.length,1);
  c.document.visibilityState='visible';c.document.emit('visibilitychange');
  assert.equal(days.at(-1),'2026-11-14');
  for(let i=0;i<10;i++){c.window.emit('focus');c.window.emit('pageshow');c.document.emit('visibilitychange');}
  assert.equal(days.length,2);assert.equal(c.timers.size,1);
  c.move('2026-11-18T03:00:00+07:00',false);c.window.emit('pageshow');
  assert.equal(days.at(-1),'2026-11-18');assert.equal(days.length,3);assert.equal(c.timers.size,1);
  c.move('2026-11-18T23:59:59+07:00');assert.equal(days.length,3);
  c.move('2026-11-19T00:00:00+07:00');assert.equal(days.at(-1),'2026-11-19');stop();
});
test('cleanup removes timer and every event listener, including late queued callbacks and remount', () => {
  const c=clock('2026-11-13T23:59:00+07:00'),days=[];
  const stop=calendar.watchWibCalendar(day=>days.push(day),c.env),late=[...c.timers.values()][0].fn;
  assert.equal(c.window.count()+c.document.count(),3);stop();stop();
  assert.equal(c.timers.size,0);assert.equal(c.window.count()+c.document.count(),0);
  c.move('2026-11-15T00:00:00+07:00',false);late();c.window.emit('focus');c.document.emit('visibilitychange');
  assert.deepEqual(days,['2026-11-13']);assert.equal(c.timers.size,0);
  const stopAgain=calendar.watchWibCalendar(day=>days.push(day),c.env);
  assert.equal(days.at(-1),'2026-11-15');assert.equal(c.timers.size,1);stopAgain();
});
test('calendar math handles missing/invalid history safely, month/leap rollover and unchanged fan/toilet intervals', () => {
  assert.equal(calendar.wibCalendarDate(Date.parse('2026-11-13T17:00:00Z')),'2026-11-14');
  for(const bad of [undefined,'','invalid','2026-02-30','2026-13-01','2026-11-13T00:00:00Z']) {
    assert.equal(calendar.maintenanceIsDue(bad,2,'2026-11-14'),true);
  }
  assert.equal(calendar.maintenanceIsDue('2026-11-12',2,'invalid'),true);
  assert.equal(calendar.maintenanceIsDue('2028-02-28',2,'2028-03-01'),true);
  assert.equal(calendar.maintenanceIsDue('2026-12-31',2,'2027-01-01'),false);
  assert.equal(calendar.maintenanceIsDue('2026-12-31',2,'2027-01-02'),true);
  for(const interval of [1,15,30]) {
    assert.equal(calendar.maintenanceIsDue('2026-10-01',interval,'2026-10-'+String(interval).padStart(2,'0')),false);
    const next=new Date(Date.parse('2026-10-01T00:00:00Z')+interval*86400000).toISOString().slice(0,10);
    assert.equal(calendar.maintenanceIsDue('2026-10-01',interval,next),true);
  }
});

test('fourteen-day fan maintenance and established toilet calendar roll over correctly', () => {
  assert.equal(calendar.maintenanceIsDue('2026-12-10',14,'2026-12-23'),false);
  assert.equal(calendar.maintenanceIsDue('2026-12-10',14,'2026-12-24'),true);
  assert.equal(calendar.maintenanceIsDue('2026-12-18',14,'2027-01-01'),true);
  for(const interval of [1,15]) {
    const next=new Date(Date.parse('2026-11-01T00:00:00Z')+interval*86400000).toISOString().slice(0,10);
    assert.equal(calendar.maintenanceIsDue('2026-11-01',interval,next),true);
  }
});
