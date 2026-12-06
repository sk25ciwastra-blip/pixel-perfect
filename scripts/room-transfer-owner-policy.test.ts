import { expect, test } from 'bun:test';
import { eligibleTransferRooms, roomTransferQuote } from '../src/lib/room-transfer-pricing';

const s='standard' as const, u='superior' as const, d='deluxe' as const;
const fee=(status:'booking'|'check_in',from:typeof s|typeof u|typeof d,to:typeof s|typeof u|typeof d,sourceRate:number,targetRate:number)=>
  roomTransferQuote({status,sourceGroup:from,targetGroup:to,sourceRate,targetRate});

test('BOOKING: same type is free, original room charge stays',()=>{
  expect(fee('booking',s,s,120000,120000)).toMatchObject({direction:'same',administrationFee:0,priceDifference:0,charge:0,refund:0});
});
test('BOOKING: lower type never discounts price or refunds',()=>{
  expect(fee('booking',d,s,240000,120000)).toMatchObject({direction:'down',administrationFee:0,priceDifference:0,charge:0,refund:0,invoiceIncrease:0});
});
test('BOOKING: upgrade costs 10000 plus positive tariff difference',()=>{
  expect(fee('booking',s,d,120000,240000)).toMatchObject({direction:'up',administrationFee:10000,priceDifference:120000,charge:130000});
});
test('CHECK-IN: same type charges 15000',()=>{
  expect(fee('check_in',u,u,170000,170000)).toMatchObject({direction:'same',administrationFee:15000,priceDifference:0,charge:15000});
});
test('CHECK-IN: downgrade charges 15000 without refund',()=>{
  expect(fee('check_in',d,s,240000,120000)).toMatchObject({direction:'down',administrationFee:15000,priceDifference:0,charge:15000,refund:0});
});
test('CHECK-IN: upgrade charges 15000 plus difference',()=>{
  expect(fee('check_in',s,u,120000,170000)).toMatchObject({direction:'up',administrationFee:15000,priceDifference:50000,charge:65000});
});
test('unknown pricing and inconsistent inputs fail closed',()=>{
  expect(()=>fee('booking',s,u,Number.NaN,170000)).toThrow();
  expect(()=>fee('booking',s,u,0,170000)).toThrow();
  expect(()=>fee('booking',s,u,120000.5,170000)).toThrow();
  expect(()=>roomTransferQuote({status:'completed' as 'booking',sourceGroup:s,targetGroup:u,sourceRate:120000,targetRate:170000})).toThrow();
});
const now=Date.parse('2035-12-03T12:00:00+07:00');
const start='2035-12-03T11:00:00+07:00', end='2035-12-04T11:00:00+07:00';
const current={id:'trx',room_id:'old',status:'booking',scheduled_check_in:start,scheduled_check_out:end,started_at:null,ends_at:null};
const rooms=[
{id:'old',room_number:'01',room_type_id:'standard',status:'occupied',active:true},
{id:'same',room_number:'02',room_type_id:'standard',status:'ready',active:true},
{id:'up',room_number:'03',room_type_id:'deluxe',status:'ready',active:true},
{id:'down',room_number:'04',room_type_id:'superior',status:'dirty',active:true},
{id:'off',room_number:'05',room_type_id:'deluxe',status:'ready',active:false},
];
test('BOOKING candidate preflight permits READY different types, blocks dirty/inactive/source',()=>{
 expect(eligibleTransferRooms(current,rooms,[current],now).map(r=>r.id)).toEqual(['same','up']);
});
test('CHECK-IN candidate preflight permits READY different types',()=>{
 const occupied={...current,status:'check_in',started_at:start,ends_at:end};
 expect(eligibleTransferRooms(occupied,rooms,[occupied],now).map(r=>r.id)).toEqual(['same','up']);
});
test('occupied target and conflicting bookings are blocked',()=>{
 const another={...current,id:'other',room_id:'up'};
 expect(eligibleTransferRooms(current,rooms,[current,another],now).map(r=>r.id)).toEqual(['same']);
 const occupied={...current,id:'other',room_id:'up',status:'check_in',ends_at:'2030-01-01T00:00:00Z'};
 expect(eligibleTransferRooms(current,rooms,[current,occupied],now).map(r=>r.id)).toEqual(['same']);
});
test('unknown destination booking schedule fails closed and an expired stay cannot transfer',()=>{
 const unknown={...current,id:'other',room_id:'up',scheduled_check_in:null};
 expect(eligibleTransferRooms(current,rooms,[current,unknown],now).map(r=>r.id)).toEqual(['same']);
 expect(eligibleTransferRooms({...current,status:'check_in',ends_at:start},rooms,[current],now)).toEqual([]);
});
