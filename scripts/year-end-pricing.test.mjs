import test from 'node:test';
import assert from 'node:assert/strict';
import { newYearExtendAllowed, isNewYearPricing, yearEndRoomPrice, yearEndOvertimeHourlyRate, recordedOvertimeBreakdown, quotedSeason, recordedSeasonCode, seasonLabel, receiptSeasonCode } from '../src/lib/year-end-pricing.ts';
const rates = [[120,100000,110000,120000],[240,140000,150000,160000],[360,180000,190000,200000],[720,340000,350000,360000],[1440,440000,450000,460000],[600,290000,300000,310000],[450,270000,280000,290000],[1380,380000,390000,400000]];
const groups = ['standard','superior','deluxe'];
test('WIB boundaries (inclusive start; exclusive end)',()=>{
  for(const [date, expected] of [['2026-12-30T23:59:59+07:00',false],['2026-12-31T00:00:00+07:00',true],['2027-01-01T04:59:59+07:00',true],['2027-01-01T05:00:00+07:00',true],['2027-01-01T23:59:59+07:00',true],['2027-01-02T00:00:00+07:00',false],['2027-12-31T00:00:00+07:00',false]]) assert.equal(isNewYearPricing(date),expected);
});
for(const [duration,...prices] of rates) for(const [i,group] of groups.entries()) test(`rate ${duration}/${group}`,()=>{
  assert.equal(yearEndRoomPrice(duration,group,'2026-12-31T10:00:00+07:00',1),prices[i]);
  assert.equal(yearEndRoomPrice(duration,group,'2027-01-01T04:59:59+07:00',1),prices[i]);
  assert.equal(yearEndRoomPrice(duration,group,'2027-01-01T05:00:00+07:00',1),prices[i]);
  assert.equal(yearEndRoomPrice(duration,group,'2027-01-01T23:59:59+07:00',1),prices[i]);
  assert.equal(yearEndRoomPrice(duration,group,'2027-01-02T00:00:00+07:00',1),1);
});
test('weekly and unknown group remain regular',()=>{
  assert.equal(yearEndRoomPrice(10080,'standard','2026-12-31T10:00:00+07:00',800000),800000);
  assert.equal(yearEndRoomPrice(120,'unknown','2026-12-31T10:00:00+07:00',1),1);
});

test('overtime rate frozen at grace expiry and recorded amounts not repriced',()=>{
  for (const [deadline,rate] of [
    ['2026-12-30T23:44:59+07:00',50000],
    ['2026-12-30T23:45:00+07:00',70000],
    ['2027-01-01T23:44:59+07:00',70000],
    ['2027-01-01T23:45:00+07:00',50000],
    ['2027-01-02T00:00:00+07:00',50000],
  ]) assert.equal(yearEndOvertimeHourlyRate(deadline),rate);
  assert.deepEqual(recordedOvertimeBreakdown(140000,2),{hours:2,hourlyRate:70000});
  assert.deepEqual(recordedOvertimeBreakdown(100000,2),{hours:2,hourlyRate:50000});
  assert.equal(recordedOvertimeBreakdown(350000,undefined),null);
});

test('display season is scoped to paid tariff, not print date or current season',()=>{
  const b={mode:'weekend',start:'2027-01-01T08:30:00+07:00',recordedAt:'2026-12-30T23:00:00+07:00',packageName:'Paket Pagi',roomType:'Superior B',basePrice:280000};
  assert.equal(seasonLabel(recordedSeasonCode(b)),'New Year Edition');
  assert.equal(recordedSeasonCode({...b,recordedAt:'2026-12-29T10:00:00+07:00',basePrice:135000}),'weekend');
  assert.equal(recordedSeasonCode({...b,recordedAt:'2026-12-29T10:00:00+07:00'}),'weekend');
  assert.equal(recordedSeasonCode({...b,basePrice:135000}),'weekend');
  assert.equal(recordedSeasonCode({...b,recordedAt:null}),'weekend');
  assert.equal(recordedSeasonCode({...b,packageName:'Paket Mingguan'}),'weekend');
  assert.equal(recordedSeasonCode({...b,start:'2027-01-02T00:00:00+07:00'}),'weekend');
  assert.equal(recordedSeasonCode({...b,start:'2026-12-31T08:30:00+07:00',recordedAt:'2026-12-29T10:00:00+07:00'}),'new_year');
  assert.equal(quotedSeason('2027-01-01T23:59:59+07:00','Paket 24 Jam','weekend'),'New Year Edition');
  assert.equal(quotedSeason('2027-01-01T10:00:00+07:00','Paket Mingguan','weekend'),'Weekend');
});
test('receipt uses earliest original payment, base price and original booking date',()=>{
 const s={day_mode:'weekend',transaction_type:'BOOKING',scheduled_check_in:'2027-01-01T08:30:00+07:00',package:'Paket Pagi',room:{type:'Superior A'},total_bill:330000,extra_guest_charge:50000,current_payment:{created_at:'2027-01-01T08:00:00+07:00'}};
 assert.equal(receiptSeasonCode(s),'new_year');
 assert.equal(receiptSeasonCode({...s,verified_transaction_created_at:'2026-12-29T10:00:00+07:00'}),'weekend');
 assert.equal(receiptSeasonCode({...s,payment_history:[{created_at:'2026-12-29T10:00:00+07:00'}]}),'weekend');
 assert.equal(receiptSeasonCode({...s,total_bill:185000}),'weekend');
 assert.equal(receiptSeasonCode({...s,verified_charge_details:{kind:'extend',extend_package:'Paket 2 Jam',deadline_before:'2027-01-01T16:00:00+07:00',event_amount:110000}}),'new_year');
});

test('legacy New Year 4h and 6h receipts retain season label',()=>{
 const b={mode:'weekend',start:'2026-12-31T10:00:00+07:00',recordedAt:'2026-12-31T08:00:00+07:00',roomType:'Standard'};
 for(const [packageName,basePrice] of [['Paket 4 Jam',120000],['Paket 4 Jam',140000],['Paket 6 Jam',140000],['Paket 6 Jam',180000]]) assert.equal(recordedSeasonCode({...b,packageName,basePrice}),'new_year');
});

test('Extend availability uses previous checkout in WIB and leaves regular season unchanged',()=>{
 for(const date of ['2026-12-31','2027-01-01']) for(const [time,p4,p6] of [['03:59',false,false],['04:00',true,false],['04:59',true,false],['05:00',true,true],['19:00',true,true],['19:01',true,false],['21:00',true,false],['21:01',false,false]]){
  const deadline=date+'T'+time+':00+07:00';
  assert.equal(newYearExtendAllowed(120,deadline),true);
  assert.equal(newYearExtendAllowed(240,deadline),p4);
  assert.equal(newYearExtendAllowed(360,deadline),p6);
 }
 for(const date of ['2026-12-30','2027-01-02']) for(const duration of [120,240,360]) assert.equal(newYearExtendAllowed(duration,date+'T23:59:00+07:00'),true);
 assert.equal(newYearExtendAllowed(240,null),false);
 assert.equal(newYearExtendAllowed(360,'invalid'),false);
});
