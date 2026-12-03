import {expect,test} from 'bun:test';
import {overviewPeriodWib,overviewKeyWib,paymentOverview,expenseOverview,transactionOverview,emptyOverviewSeries,overviewPercent,transactionChartMax,TRANSACTION_BENCHMARK} from '../src/lib/finance-overview-data';
import {splitExpenseNote} from '../src/lib/finance-expense-display';

test('Daily, Monday-week and calendar-month windows use exact WIB UTC offsets',()=>{
  const d=overviewPeriodWib('Harian','2026-12-03');
  expect(d.startIso).toBe('2026-12-02T17:00:00.000Z');
  expect(d.endIso).toBe('2026-12-03T17:00:00.000Z');
  expect(d.keys).toHaveLength(24);
  const w=overviewPeriodWib('Mingguan','2026-12-03');
  expect(w.startIso).toBe('2026-11-29T17:00:00.000Z');
  expect(w.endIso).toBe('2026-12-06T17:00:00.000Z');
  expect(w.keys).toHaveLength(7);
  const m=overviewPeriodWib('Bulanan','2026-02-15');
  expect(m.startIso).toBe('2026-01-31T17:00:00.000Z');
  expect(m.endIso).toBe('2026-02-28T17:00:00.000Z');
  expect(m.keys).toHaveLength(28);
});
test('WIB midnight and month boundary never follow viewer browser timezone',()=>{
  expect(overviewKeyWib('2026-12-02T16:59:59Z','Harian')).toBe('2026-12-02T23');
  expect(overviewKeyWib('2026-12-02T17:00:00Z','Harian')).toBe('2026-12-03T00');
  expect(overviewKeyWib('2026-11-30T17:00:00Z','Bulanan')).toBe('2026-12-01');
  expect(()=>overviewPeriodWib('Harian','2026-02-31')).toThrow();
});
test('Combined payment rows sum once per component; payment distribution equals income',()=>{
  const range=overviewPeriodWib('Harian','2026-12-03');
  const paymentRows=[
    {id:'a',created_at:'2026-12-02T17:11:00Z',amount:20000,method:'Cash'},
    {id:'b',created_at:'2026-12-02T17:11:00Z',amount:30000,method:'QRIS'},
    {id:'c',created_at:'2026-12-02T17:20:00Z',amount:50000,method:'Transfer'},
  ];
  const result=paymentOverview(paymentRows,range,'Harian');
  expect(result.total).toBe(100000);
  expect(result.methods.map(x=>x.value).reduce((a,b)=>a+b,0)).toBe(result.total);
  expect(result.methods).toHaveLength(3);
  expect(result.series[0]?.penerimaan).toBe(100000);
  expect(result.series.slice(1).every(x=>x.penerimaan===0)).toBe(true);
});
test('Owner expense category renames do not alter historical amounts',()=>{
  const spending=expenseOverview([
    {id:'x',created_at:'2026-12-03T03:00:00Z',amount:30000,category:'Prive'},
    {id:'y',created_at:'2026-12-03T04:00:00Z',amount:25000,category:'PRIBADI'},
    {id:'z',created_at:'2026-12-03T06:00:00Z',amount:5000,category:'Opex'},
  ],value=>value==='Prive'?'PRIBADI':value);
  expect(spending.total).toBe(60000);
  expect(spending.groups).toEqual([{name:'PRIBADI',value:55000},{name:'Opex',value:5000}]);
});
test('Graph Transaksi distinguishes new transactions, actual check-ins and individual extend events',()=>{
  const range=overviewPeriodWib('Harian','2026-12-03');
  const created=[{id:'bookingA',created_at:'2026-12-02T17:30:00Z',started_at:null}];
  const checkedIn=[{id:'oldBooking',created_at:'2026-11-28T05:00:00Z',started_at:'2026-12-02T18:30:00Z'}];
  const extended=[{id:'ext1',created_at:'2026-12-02T19:00:00Z'},{id:'ext2',created_at:'2026-12-02T19:30:00Z'}];
  const summary=transactionOverview(range,'Harian',created,checkedIn,extended);
  expect({baru:summary.created,ci:summary.checkedIn,extend:summary.extended}).toEqual({baru:1,ci:1,extend:2});
  expect(summary.series.reduce((n,x)=>n+x.extend,0)).toBe(2);
  expect(summary.series.reduce((n,x)=>n+x.checkIn,0)).toBe(1);
  expect(emptyOverviewSeries(range)[0]?.transaksiBaru).toBe(0);
});
test('Malformed, negative or unverified payment amount never reports Rp0',()=>{
  const range=overviewPeriodWib('Harian','2026-12-03');
  expect(()=>paymentOverview([{id:'x',created_at:'2026-12-02T17:00:00Z',amount:NaN,method:'Cash'}],range,'Harian')).toThrow();
  expect(()=>expenseOverview([{id:'x',created_at:'2026-12-02T17:00:00Z',amount:-1,category:'Opex'}],x=>x)).toThrow();
});

test('Expense purposes use stored Keperluan prefix and aliases, never fabricate missing notes',()=>{
  const items=[
    {id:'a',created_at:'2026-12-02T17:03:00Z',amount:45000,category:'OPEX',note:'Beras 2 kg — Untuk konsumsi'},
    {id:'b',created_at:'2026-12-02T17:05:00Z',amount:15000,category:'OPEX',note:'Beras 2 kg — Tambahan stok'},
    {id:'c',created_at:'2026-12-02T17:10:00Z',amount:12000,category:'PRIVE',note:'Bensin'},
    {id:'d',created_at:'2026-12-02T17:14:00Z',amount:3000,category:'PRIVE',note:null},
  ];
  const summary=expenseOverview(items,x=>x,note=>{
    const purpose=splitExpenseNote(note).keperluan;
    return purpose==='Beras 2 kg'?'BERAS 2KG':purpose==='—'?'Tidak dicatat':purpose;
  });
  expect(summary.total).toBe(75000);
  expect(summary.expenseCount).toBe(4);
  expect(summary.purposes).toEqual([
    {name:'BERAS 2KG',value:60000,count:2},
    {name:'Bensin',value:12000,count:1},
    {name:'Tidak dicatat',value:3000,count:1},
  ]);
  expect(summary.purposes.reduce((sum,p)=>sum+p.value,0)).toBe(summary.total);
});
test('One transaction split across multiple payment rows counts once for each method, no double-counted amounts',()=>{
  const range=overviewPeriodWib('Harian','2026-12-03');
  const rows=[
    {id:'cashA',transaction_id:'TRX-1',created_at:'2026-12-02T17:11:00Z',amount:10000,method:'Cash'},
    {id:'cashB',transaction_id:'TRX-1',created_at:'2026-12-02T17:12:00Z',amount:20000,method:'Cash'},
    {id:'qrisA',transaction_id:'TRX-1',created_at:'2026-12-02T17:13:00Z',amount:30000,method:'QRIS'},
    {id:'qrisB',transaction_id:'TRX-2',created_at:'2026-12-02T17:14:00Z',amount:40000,method:'QRIS'},
  ];
  const result=paymentOverview(rows,range,'Harian');
  expect(result.total).toBe(100000);
  expect(result.paymentCount).toBe(4);
  expect(result.methods.find(x=>x.name==='Cash')).toEqual({name:'Cash',value:30000,count:1});
  expect(result.methods.find(x=>x.name==='QRIS')).toEqual({name:'QRIS',value:70000,count:2});
});
test('Graph transaction minimum target is 50, exceeds 50 without clipping actual high values',()=>{
  const range=overviewPeriodWib('Mingguan','2026-12-03');
  expect(TRANSACTION_BENCHMARK).toBe(50);
  expect(transactionChartMax(emptyOverviewSeries(range))).toBe(50);
  const high=emptyOverviewSeries(range);
  if(!high[0]) throw new Error('Missing fixture');
  high[0].transaksiBaru=73;
  expect(transactionChartMax(high)).toBe(80);
  expect(overviewPercent(45,50)).toBe(90);
  expect(overviewPercent(0,0)).toBe(0);
});
