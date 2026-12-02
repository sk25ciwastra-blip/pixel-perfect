import { expect, test } from 'bun:test';
import { bookingTransferCandidates } from '../src/lib/booking-room-transfer';

const start='2035-12-03T07:00:00+07:00';
const end='2035-12-04T07:00:00+07:00';
const rooms=[
 {id:'room10',room_number:'10',room_type_id:'deluxe',status:'dirty',active:true},
 {id:'room05',room_number:'05',room_type_id:'deluxe',status:'ready',active:true},
 {id:'room13',room_number:'13',room_type_id:'deluxe',status:'ready',active:true},
 {id:'room14',room_number:'14',room_type_id:'deluxe',status:'occupied',active:true},
 {id:'room06',room_number:'06',room_type_id:'standard',status:'ready',active:true},
 {id:'room07',room_number:'07',room_type_id:'deluxe',status:'ready',active:false},
];
const booking={id:'ij',room_id:'room10',status:'booking',scheduled_check_in:start,
 scheduled_check_out:end,started_at:null,ends_at:null};

test('Same-type READY rooms are possible even when old Booking room is DIRTY',()=>{
 expect(bookingTransferCandidates(booking,rooms,[booking]).map(x=>x.room_number)).toEqual(['05','13']);
});
test('Active occupied, wrong-type, inactive and source rooms never appear',()=>{
 const ids=bookingTransferCandidates(booking,rooms,[booking]).map(x=>x.id);
 for (const x of ['room10','room06','room14','room07']) expect(ids).not.toContain(x);
});
test('Destination with overlapping Booking, including future interval, is excluded',()=>{
 const other={...booking,id:'other',room_id:'room05',scheduled_check_in:'2035-12-03T12:00:00+07:00'};
 expect(bookingTransferCandidates(booking,rooms,[booking,other]).map(x=>x.id)).toEqual(['room13']);
});
test('Destination with active check-in is excluded even if its ends_at is in the past',()=>{
 const stay={...booking,id:'occupied',room_id:'room05',status:'check_in',
  scheduled_check_in:null,scheduled_check_out:null,started_at:'2030-01-01T00:00:00Z',
  ends_at:'2030-01-02T00:00:00Z'};
 expect(bookingTransferCandidates(booking,rooms,[booking,stay]).map(x=>x.id)).toEqual(['room13']);
});
test('Unknown schedule on target fails closed',()=>{
 const unknown={...booking,id:'unknown',room_id:'room05',scheduled_check_in:null};
 expect(bookingTransferCandidates(booking,rooms,[booking,unknown]).map(x=>x.id)).toEqual(['room13']);
});
test('Completed bookings and missing/invalid source schedules yield no choices',()=>{
 expect(bookingTransferCandidates({...booking,status:'check_in'},rooms,[booking])).toEqual([]);
 expect(bookingTransferCandidates({...booking,scheduled_check_out:null},rooms,[booking])).toEqual([]);
 expect(bookingTransferCandidates({...booking,scheduled_check_in:'invalid'},rooms,[booking])).toEqual([]);
});
