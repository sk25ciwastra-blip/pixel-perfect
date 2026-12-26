import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rankRoomsForSlot, rankRoomOptions, completeSchedule, roomGapBeforeNextBooking } from '../src/lib/smart-room-allocation';
import type { BookablePackage, RoomBlock } from '../src/lib/booking-slot-availability';

const at = (hour:number) => Date.parse('2026-12-26T00:00:00+07:00') + hour*3600000;
const room = (id:string, type='Superior A', status='ready', active=true) =>
  ({id, room_number:id, room_type_id:type, status, active});
const block = (id:string, room_id:string, start:number, end:number, status='booking', archived=false):RoomBlock & {id:string} =>
  ({id, room_id, status, started_at:new Date(at(start)).toISOString(), ends_at:new Date(at(end)).toISOString(),
    scheduled_check_in:new Date(at(start)).toISOString(), scheduled_check_out:new Date(at(end)).toISOString(),
    demo_archived_at: archived ? new Date(at(1)).toISOString() : null});
const pack = (id:string,h:number):BookablePackage => ({id,name:id,active:true,time_mode:'duration',duration_minutes:h*60,
  checkin_start_time:null,checkin_end_time:null,checkout_time:null});
const p2=pack('P2',2),p6=pack('P6',6);
const ids = (rows: {room:{id:string}}[]) => rows.map(row=>row.room.id);
const rank = (rooms:ReturnType<typeof room>[], blocks:ReturnType<typeof block>[], scheduled=false, complete=true) =>
  rankRoomsForSlot(rooms,blocks,'Superior A',{startMs:at(10),endMs:at(12)},scheduled,complete,at(8));
const options = (rooms:ReturnType<typeof room>[],blocks:ReturnType<typeof block>[],packageId='',limited=true) =>
  rankRoomOptions(rooms,blocks,'Superior A',[p2,p6],packageId,at(10),false,true,limited,()=>130000,at(10));

test('walk-in fills smallest full gap; exact boundary allowed, other types/dirty inactive blocked',()=>{
  assert.deepEqual(ids(rank([room('01'),room('02'),room('03','Deluxe'),room('04','Superior A','dirty'),
    room('05','Superior A','ready',false),room('06')], [block('a','02',12,14),block('b','06',11,14)])),['02','01']);
});
test('scheduled booking prioritizes projected checkout, then closest previous booking',()=>{
  assert.deepEqual(ids(rank([room('01'),room('02','Superior A','occupied'),room('03')],[
    block('a','02',7,10,'check_in'),block('b','03',8.5,10)],true)),['02','03','01']);
});
test('overdue active stay and unresolved previous booking never recommended',()=>{
  assert.deepEqual(ids(rank([room('01'),room('02','Superior A','occupied'),room('03')],[
    block('a','01',4,6),block('b','02',4,7,'check_in')],true)),['03']);
});
test('malformed schedule blocks; archive does not constrain; deterministic numbering',()=>{
  assert.deepEqual(ids(rank([room('10'),room('02'),room('04')],[
    {...block('bad','04',12,14),scheduled_check_out:null},block('arch','02',11,13,'booking',true)])),['02','10']);
});
test('incomplete data and invalid time produce no advice',()=>{
  assert.deepEqual(rank([room('01')],[],false,false),[]);
  assert.deepEqual(rankRoomsForSlot([room('01')],[],'Superior A',{startMs:NaN,endMs:at(12)},false,true),[]);
  assert.equal(completeSchedule([],null),false);
  assert.equal(completeSchedule([1,2],3),false);
  assert.equal(completeSchedule([],0),true);
});
test('provisional ranking changes with package without selecting or mutating room',()=>{
  const rooms=[room('01'),room('02')], blocks=[block('a','01',12,14),block('b','02',16,18)];
  assert.deepEqual(ids(options(rooms,blocks)),['01','02']);
  assert.deepEqual(ids(options(rooms,blocks,'P6')),['02','01']);
  assert.equal(rooms[0].id,'01');
  assert.equal(options(rooms,blocks,'P6')[1].limited,true);
});
test('limited only when enabled, full first, longest limited interval next',()=>{
  const rooms=[room('01'),room('02'),room('03')], blocks=[block('a','01',11,14),block('b','02',13,15)];
  assert.deepEqual(ids(options(rooms,blocks,'P6')),['03','02','01']);
  assert.deepEqual(ids(options(rooms,blocks,'P6',false)),['03']);
});
test('dashboard displays actual ready gap or projected occupied gap; overlap/unknown blocked',()=>{
  const blocks=[block('a','01',12,14)];
  assert.deepEqual(roomGapBeforeNextBooking(room('01'),blocks,at(10),true),
    {bookingId:'a',nextBookingMs:at(12),minutes:120,projected:false});
  assert.equal(roomGapBeforeNextBooking(room('01','Superior A','occupied'),[...blocks,block('s','01',9,11,'check_in')],at(10),true)?.minutes,60);
  assert.equal(roomGapBeforeNextBooking(room('01','Superior A','occupied'),[...blocks,block('s','01',9,13,'check_in')],at(10),true),null);
  assert.equal(roomGapBeforeNextBooking(room('01'),blocks,at(10),false),null);
});
test('no valid pricing, unknown package, or different selected type produces no recommendation',()=>{
  assert.deepEqual(rankRoomOptions([room('01')],[],'Superior A',[p2],'missing',at(10),false,true,true,()=>100,at(10)),[]);
  assert.deepEqual(rankRoomOptions([room('01')],[],'Superior A',[p2],'P2',at(10),false,true,true,()=>0,at(10)),[]);
  assert.deepEqual(rankRoomOptions([room('01')],[],'Deluxe',[p2],'P2',at(10),false,true,true,()=>100,at(10)),[]);
});

test('booking farther than 24 hours still constrains a relevant package',()=>{
  const rooms=[room('01'),room('02')];
  const rows=rankRoomsForSlot(rooms,[block('future','01',48,52)],'Superior A',
    {startMs:at(46),endMs:at(50)},true,true,at(10));
  assert.deepEqual(ids(rows),['02']);
});
test('a late pending booking never becomes available merely because planned checkout passed',()=>{
  assert.deepEqual(ids(options([room('01'),room('02')],[block('late','01',6,8)],'P2')),['02']);
});
test('a new booking that becomes due after the form clock tick never yields a limited recommendation',()=>{
  const rows=rankRoomOptions([room('01')],[block('due','01',10.01,12)],'Superior A',
    [p2],'P2',at(10),false,true,true,()=>130000,at(10.02));
  assert.deepEqual(rows,[]);
});
