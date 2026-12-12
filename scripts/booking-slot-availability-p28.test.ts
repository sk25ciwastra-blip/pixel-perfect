import {test,expect} from 'bun:test';
import {packageStayWindow,hasRoomScheduleConflict,isRoomAvailableForSlot,hasBookablePackage,previewWalkInBeforeBooking,type BookablePackage,type BookableRoom,type RoomBlock}
  from '../src/lib/booking-slot-availability';
const at=(s:string)=>Date.parse(s);
const pkg=(name:string,mode:string,duration:number,from:string|null=null,to:string|null=null,checkout:string|null=null):BookablePackage=>({
  id:name,active:true,name,time_mode:mode,duration_minutes:duration,
  checkin_start_time:from,checkin_end_time:to,checkout_time:checkout,
});
const two=pkg('Paket 2 Jam','duration_midnight_cap',120,'06:00:00','23:30:00');
const four=pkg('Paket 4 Jam','duration_midnight_cap',240,'06:00:00','21:30:00');
const six=pkg('Paket 6 Jam','duration_midnight_cap',360,'04:30:00','19:30:00');
const pagi=pkg('Paket Pagi','fixed_window',450,'08:30:00','12:00:00','16:00:00');
const malam=pkg('Paket Malam','fixed_window',600,'21:30:00','04:00:00','08:00:00');
const harian=pkg('Paket Harian','fixed_window',1380,'13:00:00','04:00:00','12:00:00');
test('Paket 2/4/6 are hidden before/after official check-in window and stop at midnight',()=>{
  expect(packageStayWindow(two,at('2026-12-10T05:59:00+07:00'))).toBeNull();
  expect(packageStayWindow(two,at('2026-12-10T23:31:00+07:00'))).toBeNull();
  expect(new Date(packageStayWindow(two,at('2026-12-10T23:30:00+07:00'))!.endMs).toISOString()).toBe('2026-12-10T17:00:00.000Z');
  expect(packageStayWindow(four,at('2026-12-10T21:31:00+07:00'))).toBeNull();
  expect(packageStayWindow(six,at('2026-12-10T19:31:00+07:00'))).toBeNull();
});
test('Pagi, Malam and Harian honor actual fixed-time windows',()=>{
  expect(packageStayWindow(pagi,at('2026-12-10T08:29:00+07:00'))).toBeNull();
  expect(new Date(packageStayWindow(pagi,at('2026-12-10T08:30:00+07:00'))!.endMs).toISOString()).toBe('2026-12-10T09:00:00.000Z');
  expect(packageStayWindow(malam,at('2026-12-10T20:00:00+07:00'))).toBeNull();
  expect(new Date(packageStayWindow(malam,at('2026-12-10T22:00:00+07:00'))!.endMs).toISOString()).toBe('2026-12-11T01:00:00.000Z');
  expect(new Date(packageStayWindow(malam,at('2026-12-11T03:00:00+07:00'))!.endMs).toISOString()).toBe('2026-12-11T01:00:00.000Z');
  expect(new Date(packageStayWindow(harian,at('2026-12-10T13:00:00+07:00'))!.endMs).toISOString()).toBe('2026-12-11T05:00:00.000Z');
});
test('12/24 hour packages respect duration anywhere; negative and unknown packages excluded',()=>{
  const twelve=pkg('Paket 12 Jam','duration',720);
  const slot=packageStayWindow(twelve,at('2026-12-11T01:00:00+07:00'))!;
  expect(slot.endMs-slot.startMs).toBe(720*60000);
  expect(packageStayWindow(pkg('bad','unknown',120),at('2026-12-11T01:00:00+07:00'))).toBeNull();
});
test('occupied Deluxe 05 is omitted from direct check-in, available Deluxe 10 stays; all busy removes type',()=>{
  const deluxe05:BookableRoom={id:'05',room_type_id:'Deluxe',status:'occupied',active:true};
  const deluxe10:BookableRoom={id:'10',room_type_id:'Deluxe',status:'ready',active:true};
  const start=at('2026-12-10T10:00:00+07:00');
  const price=(id:string,pid:string)=>id==='Deluxe'&&pid===two.id?100_000:0;
  expect(hasBookablePackage(deluxe05,[two],start,false,[],price)).toBe(false);
  expect(hasBookablePackage(deluxe10,[two],start,false,[],price)).toBe(true);
  const bothBusy=[deluxe05,{...deluxe10,status:'occupied'}];
  expect(bothBusy.some(r=>hasBookablePackage(r,[two],start,false,[],price))).toBe(false);
});
test('future reservation checks actual overlapping intervals, but allows occupied room after checkout',()=>{
  const room:BookableRoom={id:'05',room_type_id:'Deluxe',active:true,status:'occupied'};
  const tx:RoomBlock={room_id:'05',status:'check_in',started_at:'2026-12-10T09:00:00+07:00',
    ends_at:'2026-12-10T14:00:00+07:00',scheduled_check_in:null,scheduled_check_out:null};
  const concurrent=packageStayWindow(two,at('2026-12-10T13:00:00+07:00'))!;
  const later=packageStayWindow(two,at('2026-12-10T14:00:00+07:00'))!;
  expect(hasRoomScheduleConflict('05',concurrent,[tx])).toBe(true);
  expect(isRoomAvailableForSlot(room,concurrent,[tx],true)).toBe(false);
  expect(isRoomAvailableForSlot(room,later,[tx],true)).toBe(true);
  const booking:RoomBlock={room_id:'05',status:'booking',
    scheduled_check_in:'2026-12-10T14:30:00+07:00',
    scheduled_check_out:'2026-12-10T16:30:00+07:00',started_at:null,ends_at:null};
  expect(isRoomAvailableForSlot(room,later,[tx,booking],true)).toBe(false);
  expect(isRoomAvailableForSlot({...room,status:'ready'},later,[booking],false)).toBe(false);
});
test('unfinished malformed active bookings fail closed and cancelled bookings do not block',()=>{
  const room:BookableRoom={id:'10',room_type_id:'Deluxe',active:true,status:'ready'};
  const slot=packageStayWindow(two,at('2026-12-10T18:00:00+07:00'))!;
  const unknown:RoomBlock={room_id:'10',status:'booking',started_at:null,ends_at:null,
    scheduled_check_in:null,scheduled_check_out:null};
  expect(isRoomAvailableForSlot(room,slot,[unknown],false)).toBe(false);
  expect(isRoomAvailableForSlot(room,slot,[{...unknown,status:'cancelled'}],false)).toBe(true);
});

test('limited Walk-in preview offers exact 95 minutes, no buffer, and leaves strict live gate intact',()=>{
  const room:BookableRoom={id:'05',room_type_id:'Deluxe',status:'ready',active:true};
  const normal=packageStayWindow(two,at('2026-12-12T08:25:00+07:00'))!;
  const booking={id:'b1',room_id:'05',status:'booking',scheduled_check_in:'2026-12-12T10:00:00+07:00',scheduled_check_out:'2026-12-12T12:00:00+07:00',started_at:null,ends_at:null};
  expect(previewWalkInBeforeBooking(room,normal,[booking])).toEqual({
    kind:'limited',window:{startMs:normal.startMs,endMs:at(booking.scheduled_check_in)},
    normalEndMs:normal.endMs,limitingBookingId:'b1',availableMinutes:95,reducedMinutes:25,
  });
  expect(isRoomAvailableForSlot(room,normal,[booking],false)).toBe(false);
  expect(previewWalkInBeforeBooking(room,packageStayWindow(two,at('2026-12-12T08:00:00+07:00')),[booking]).kind).toBe('normal');
  expect(previewWalkInBeforeBooking(room,packageStayWindow(two,at('2026-12-12T10:00:00+07:00')),[booking]).kind).toBe('blocked');
  expect(previewWalkInBeforeBooking(room,packageStayWindow(two,at('2026-12-12T13:00:00+07:00')),[booking]).kind).toBe('blocked');
  expect(previewWalkInBeforeBooking({...room,status:'dirty'},normal,[booking]).kind).toBe('blocked');
  expect(previewWalkInBeforeBooking(room,normal,[{...booking,status:'check_in'}]).kind).toBe('blocked');
  expect(previewWalkInBeforeBooking(room,normal,[{...booking,scheduled_check_out:null}]).kind).toBe('blocked');
  expect(previewWalkInBeforeBooking(room,normal,[{...booking,status:'cancelled'}]).kind).toBe('normal');
  expect(previewWalkInBeforeBooking(room,normal,[{...booking,room_id:'10'}]).kind).toBe('normal');
  const earlier={...booking,id:'b0',scheduled_check_in:'2026-12-12T08:25:30+07:00'};
  const short=previewWalkInBeforeBooking(room,normal,[booking,earlier]);
  expect(short.kind).toBe('limited');
  if(short.kind==='limited'){
    expect(short.limitingBookingId).toBe('b0');
    expect(short.window.endMs).toBe(at(earlier.scheduled_check_in));
    expect(short.availableMinutes).toBe(0); // sub-minute duration is positive, UI must show seconds
  }
});
