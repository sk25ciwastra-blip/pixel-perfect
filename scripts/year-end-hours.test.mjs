import test from 'node:test';
import assert from 'node:assert/strict';
import {packageStayWindow,hasRoomScheduleConflict,isRoomAvailableForSlot} from '../src/lib/booking-slot-availability.ts';
const at=s=>Date.parse(s);
const pkg=(minutes,mode='duration_midnight_cap',start='06:00',end='21:30',checkout=null)=>({id:String(minutes),name:'Fixture',active:true,time_mode:mode,duration_minutes:minutes,checkin_start_time:start,checkin_end_time:end,checkout_time:checkout});
for(const minutes of [120,240,360])test('full duration during special season only: '+minutes,()=>{
 const p=pkg(minutes);
 for(const time of minutes===120?['2026-12-31T00:00:00+07:00','2026-12-31T23:59:00+07:00','2027-01-01T23:59:59+07:00']:minutes===240?['2026-12-31T04:00:00+07:00','2027-01-01T21:00:00+07:00']:['2026-12-31T05:00:00+07:00','2027-01-01T19:00:00+07:00']){
  const startMs=at(time);assert.deepEqual(packageStayWindow(p,startMs),{startMs,endMs:startMs+minutes*60000});
 }
 for(const time of ['2026-12-30T02:00:00+07:00','2026-12-30T23:59:59+07:00','2027-01-02T00:00:00+07:00','2027-12-31T00:00:00+07:00'])assert.equal(packageStayWindow(p,at(time)),null);
 assert.equal(packageStayWindow({...p,active:false},at('2027-01-01T12:00:00+07:00')),null);
 assert.equal(packageStayWindow(pkg(minutes,'duration_midnight_cap','06:00','23:30'),at('2027-01-02T23:30:00+07:00')).endMs,at('2027-01-03T00:00:00+07:00'));
});
test('fixed packages unchanged, including their nighttime slots',()=>{
 for(const [p,allowed,expected,denied] of [
 [pkg(450,'fixed_window','08:30','12:00','16:00'),'2027-01-01T08:30:00+07:00','2027-01-01T16:00:00+07:00','2027-01-01T02:00:00+07:00'],
 [pkg(600,'fixed_window','21:30','04:00','08:00'),'2027-01-01T21:30:00+07:00','2027-01-02T08:00:00+07:00','2027-01-01T12:00:00+07:00'],
 [pkg(1380,'fixed_window','13:00','04:00','12:00'),'2027-01-01T13:00:00+07:00','2027-01-02T12:00:00+07:00','2027-01-01T08:00:00+07:00']]){
  assert.equal(packageStayWindow(p,at(allowed)).endMs,at(expected));assert.equal(packageStayWindow(p,at(denied)),null);
 }
 for(const minutes of [720,1440])assert.equal(packageStayWindow(pkg(minutes,'duration'),at('2027-01-01T23:59:00+07:00')).endMs,at('2027-01-01T23:59:00+07:00')+minutes*60000);
 assert.equal(packageStayWindow(pkg(10080,'fixed_days_checkout',null,null,'12:00'),at('2027-01-01T13:00:00+07:00')).endMs,at('2027-01-08T12:00:00+07:00'));
});
test('room conflict remains enforced across the holiday boundary',()=>{
 const slot=packageStayWindow(pkg(120),at('2027-01-01T23:59:00+07:00'));
 const room={id:'room',room_type_id:'standard',status:'ready',active:true};
 const blocks=[{room_id:room.id,status:'booking',started_at:null,ends_at:null,scheduled_check_in:'2027-01-02T01:00:00+07:00',scheduled_check_out:'2027-01-02T03:00:00+07:00'}];
 assert.equal(hasRoomScheduleConflict(room.id,slot,blocks),true);
 assert.equal(isRoomAvailableForSlot(room,slot,blocks,false),false);
 assert.equal(isRoomAvailableForSlot({...room,active:false},slot,[],false),false);
 assert.equal(isRoomAvailableForSlot(room,slot,[],false),true);
});

test('revised short package windows reject out-of-hours starts',()=>{
 for(const [minutes,early,late] of [[240,'03:59','21:01'],[360,'04:59','19:01']]) for(const day of ['2026-12-31','2027-01-01']) for(const time of [early,late]) assert.equal(packageStayWindow(pkg(minutes),at(day+'T'+time+':00+07:00')),null);
});
