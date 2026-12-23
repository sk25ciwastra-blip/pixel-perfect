import test from 'node:test';
import assert from 'node:assert/strict';
import { isNewYearPricing, yearEndRoomPrice } from '../src/lib/year-end-pricing.ts';
const rates = [[120,100000,110000,120000],[240,120000,130000,140000],[360,140000,150000,160000],[720,340000,350000,360000],[1440,440000,450000,460000],[600,290000,300000,310000],[450,270000,280000,290000],[1380,380000,390000,400000]];
const groups = ['standard','superior','deluxe'];
test('WIB boundaries (inclusive start; exclusive end)',()=>{
  for(const [date, expected] of [['2026-12-30T23:59:59+07:00',false],['2026-12-31T00:00:00+07:00',true],['2027-01-01T04:59:59+07:00',true],['2027-01-01T05:00:00+07:00',false],['2027-12-31T00:00:00+07:00',false]]) assert.equal(isNewYearPricing(date),expected);
});
for(const [duration,...prices] of rates) for(const [i,group] of groups.entries()) test(`rate ${duration}/${group}`,()=>{
  assert.equal(yearEndRoomPrice(duration,group,'2026-12-31T10:00:00+07:00',1),prices[i]);
  assert.equal(yearEndRoomPrice(duration,group,'2027-01-01T04:59:59+07:00',1),prices[i]);
  assert.equal(yearEndRoomPrice(duration,group,'2027-01-01T05:00:00+07:00',1),1);
});
test('weekly and unknown group remain regular',()=>{
  assert.equal(yearEndRoomPrice(10080,'standard','2026-12-31T10:00:00+07:00',800000),800000);
  assert.equal(yearEndRoomPrice(120,'unknown','2026-12-31T10:00:00+07:00',1),1);
});
