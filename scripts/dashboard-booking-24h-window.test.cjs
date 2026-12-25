const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/lib/dashboard-booking-window.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const context = { exports: {}, require, Intl, Date };
vm.runInNewContext(compiled, context);
const { bookingDalamPantauanStatusKamar: eligible, buatBarisPantauanStatusKamar: rows } = context.exports;

const ci = '2026-12-05T17:00:00Z'; // Sunday 6 Dec, 00:00 WIB
const co = '2026-12-06T05:00:00Z'; // Sunday 6 Dec, 12:00 WIB
const at = (time) => Date.parse(time);

test('Booking appears at exactly 24h before scheduled check-in, not earlier', () => {
  assert.equal(eligible(ci, co, at('2026-12-04T16:59:59Z')), false);
  assert.equal(eligible(ci, co, at('2026-12-04T17:00:00Z')), true);
  assert.equal(eligible(ci, co, at('2026-12-05T16:30:00Z')), true);
});

test('Unresolved Booking stays visible beyond checkout and across WIB dates', () => {
  assert.equal(eligible(ci, co, at('2026-12-05T17:00:00Z')), true);
  assert.equal(eligible(ci, co, at('2026-12-06T05:30:00Z')), true);
  assert.equal(eligible(ci, co, at('2026-12-06T17:00:00Z')), true); // Next WIB day
  assert.equal(eligible(ci, co, at('2027-01-08T10:00:00Z')), true); // Never auto-hidden
});

test('Invalid Booking schedules stay visible for verification; invalid clock is rejected', () => {
  assert.equal(eligible(null, co, at('2026-12-05T16:30:00Z')), true);
  assert.equal(eligible(ci, null, at('2026-12-05T16:30:00Z')), true);
  assert.equal(eligible(ci, '2026-12-05T16:59:59Z', at('2026-12-05T16:30:00Z')), true);
  assert.equal(eligible('bad', co, Date.now()), true);
  assert.equal(eligible(ci, co, NaN), false);
});

test('Occupied room 11 and upcoming Booking show two independent transaction rows', () => {
  const rooms = [{id:'room11',room_type_id:'superior'}];
  const occupied=[{room:{id:'room11'},transaksi:{id:'BTRDTRX-000121',status:'check_in'}}];
  const bookings=[{id:'booking126',room_id:'room11',status:'booking',scheduled_check_in:ci,
    transaction_number:'BTRDTRX-000126'}];
  const result=rows(rooms,occupied,bookings,[{id:'superior',name:'Superior A'}]);
  assert.equal(result.length,2);
  assert.equal(result[0].terisi.transaksi.id,'BTRDTRX-000121');
  assert.equal(result[0].booking,undefined);
  assert.equal(result[1].booking.transaction_number,'BTRDTRX-000126');
  assert.equal(result[1].terisi,undefined);
  assert.equal(result[1].room.id,'room11');
  assert.equal(result[0].bookingBerikutnya.id,'booking126');
});

test('Unoccupied room and multiple incoming bookings have distinct ordered rows', () => {
  const rooms=[{id:'room11',room_type_id:'superior'},{id:'room12',room_type_id:'standard'}];
  const bookings=[
    {id:'later',room_id:'room11',scheduled_check_in:'2026-12-06T18:00:00Z'},
    {id:'earlier',room_id:'room11',scheduled_check_in:ci},
  ];
  const result=rows(rooms,[],bookings,[{id:'superior'},{id:'standard'}]);
  assert.equal(result.length,2);
  assert.equal(result[0].booking.id,'earlier');
  assert.equal(result[1].booking.id,'later');
  assert.equal(result[0].bookingBerikutnya.id,'later');
});

test('Dashboard renders each transaction by unique key and guards Check-in until room READY', () => {
  const page=fs.readFileSync(path.join(__dirname,'../src/routes/index.tsx'),'utf8');
  assert.match(page,/bookingDalamPantauanStatusKamar\(item\.scheduled_check_in, item\.scheduled_check_out, sekarang\)/);
  assert.match(page,/buatBarisPantauanStatusKamar\(kamarAktif, kamarTerisi, bookingDipantau, roomTypes\.rows\)/);
  assert.match(page,/key=\{\`\$\{room\.id\}:\$\{item\?\.id/);
  assert.match(page,/room\.status !== "ready" \? "Kamar belum READY/);
  assert.ok(page.includes('label={terisi ? "Tamu sudah Check-in" : booking ? bookingCheckInReason || "Check-in Booking" : "Check-in tidak tersedia"}'));
  assert.ok(page.includes('disabled={Boolean(terisi) || !booking || Boolean(bookingCheckInReason)}'));
  assert.ok(page.includes('if (!terisi && booking && !bookingCheckInReason) setBookingCheckInId(booking.id)'));
});

test('Physically READY room warns about unresolved Booking before walk-in', () => {
  const page = fs.readFileSync(path.join(__dirname, '../src/routes/kamar.tsx'), 'utf8');
  assert.match(page, /const bookingTerpantau = useMemo/);
  assert.match(page, /bookingDalamPantauanStatusKamar\(booking\.scheduled_check_in, booking\.scheduled_check_out, waktuSekarang\)/);
  assert.match(page, /booking\.status !== "booking"/);
  assert.match(page, /bookingBelumDitangani\(room\.id\)/);
  assert.match(page, /data-pending-booking=\{bookingBelumCheckIn/);
  assert.match(page, /BOOKING BELUM DITANGANI/);
  assert.match(page, /Buka Daftar Booking/);
  assert.match(page, /Check-in Langsung ditahan sementara/);
  // No direct update/cancel/settlement from the presentation layer.
  assert.doesNotMatch(page, /\.update\(\{\s*status:\s*['"]cancelled/);
});

test('Global timer order ignores room number and interleaves future bookings with active stays', () => {
  const sort=context.exports.urutkanBarisStatusKamar;
  const now=Date.parse('2026-12-12T12:46:00Z');
  const stay=(id,end)=>({room:{id},terisi:{transaksi:{id,ends_at:end}}});
  const booking=(id,start,end)=>({room:{id},booking:{id,scheduled_check_in:start,scheduled_check_out:end}});
  const input=[
    booking('04','2026-12-13T04:00:00Z','2026-12-13T10:00:00Z'),
    stay('02','2026-12-13T05:00:00Z'),stay('05','2026-12-12T13:54:00Z'),
    stay('03','2026-12-13T00:16:00Z'),stay('10','2026-12-13T05:00:00Z'),
    stay('expired','2026-12-12T12:00:00Z'),stay('unknown',null)
  ];
  assert.deepEqual(Array.from(sort(input,now),x=>x.room.id),['expired','05','03','04','02','10','unknown']);
  assert.equal(input[0].room.id,'04','must not mutate source');
});
test('Booking timer switches from arrival to planned checkout after arrival',()=>{
  const deadline=context.exports.batasTimerStatusKamar;
  const row={room:{id:'11'},booking:{id:'b',scheduled_check_in:ci,scheduled_check_out:co}};
  assert.equal(deadline(row,Date.parse(ci)),Date.parse(ci));
  assert.equal(deadline(row,Date.parse(ci)+1),Date.parse(co));
  assert.equal(deadline({...row,booking:{...row.booking,scheduled_check_out:null}},Date.parse(ci)),Infinity);
});
