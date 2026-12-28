import assert from 'node:assert/strict';
import { wibDayBounds, countGuestVisitsToday, stayActivityTotals, unoccupiedRoomsByType, classifyGuestVisitsToday, dashboardRoomSlots, dailyTransactionProgress, transactionProgressColor } from '../src/lib/dashboard-stay-activity.ts';
const bounds = wibDayBounds('2026-12-28T08:00:00+07:00');
const stay = (id, guest_id, started_at, status = 'check_out', demo_archived_at = null) => ({ id, guest_id, started_at, status, demo_archived_at });
const history = [
  stay('7','c','2026-12-28T09:00:00+07:00','check_in'),
  stay('1','a','2026-12-27T23:59:59+07:00'),
  stay('2','a','2026-12-28T00:00:00+07:00'),
  stay('3','b',null,'booking'),
  stay('4','b','2026-12-28T01:00:00+07:00'),
  stay('5','b','2026-12-28T08:00:00+07:00'),
  stay('6','c','2026-12-27T09:00:00+07:00','check_out','2026-12-27T12:00:00+07:00'),
  stay('8','d','2026-12-29T00:00:00+07:00','check_in'),
  stay('9','c','2026-12-26T10:00:00+07:00','cancelled'),
];
assert.deepEqual(countGuestVisitsToday([...history, history[0]], bounds), {newGuests:2, returningGuests:2});
assert.deepEqual(countGuestVisitsToday([], bounds), {newGuests:0, returningGuests:0});
assert.equal(stayActivityTotals(4, 3).total, 7);
const types = ['STANDARD','Superior A','Superior B','Deluxe'].map((name,id)=>({id:String(id),name}));
const rooms = [4,1,2,3].flatMap((total,type)=>Array.from({length:total},(_,i)=>({id:`${type}-${i}`,room_type_id:String(type),active:true,status:type===1||type===3&&i<2?'occupied':i===0?'dirty':'ready'})));
rooms.push({id:'inactive',room_type_id:'0',active:false,status:'ready'});
assert.deepEqual(unoccupiedRoomsByType(rooms,types).map(x=>x.count),[4,0,2,1]);
assert.equal(unoccupiedRoomsByType(rooms,[]),null);
console.log('Dashboard guest classification and unoccupied room types: PASS');

// Center both metric groups; keep the ordered occupancy ring/count and tiles.
import { readFileSync } from 'node:fs';
const route = readFileSync(new URL('../src/routes/index.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/components/dashboard-stay-kpis.css', import.meta.url), 'utf8');
const occupancy = route.slice(route.indexOf('<div className="db-occupancy-main">'), route.indexOf('aria-label="Kamar siap disewa menurut tipe'));
assert.ok(occupancy.indexOf('<OccupancyRing') < occupancy.indexOf('className="db-occupancy-count"'));
assert.ok(occupancy.includes('db-occupancy-capacity') && occupancy.includes('Jumlah kamar'));
assert.match(route, /className="db-activity-main db-transactions-main">/);
assert.match(css, /\.db-occupancy-main, \.db-activity-main\s*\{[^}]*justify-content: center;/);
assert.match(css, /\.db-transactions-main\s*\{[^}]*flex-direction:row;/);
console.log('Dashboard centered KPI layout contract: PASS');

const result = classifyGuestVisitsToday(history,bounds);
assert.deepEqual(result.newVisits.map(x=>x.id),['4','7']);
assert.deepEqual(result.returningVisits.map(x=>x.id),['2','5']);
const now = Date.parse('2026-12-28T08:00:00+07:00');
const slotRooms = ['01','02','03','04','05','06'].map((room_number,i)=>({id:String(i),room_number,room_type_id:'0',active:true,status:i===3?'dirty':'ready'}));
const booking = (room_id, start, end) => ({room_id,status:'booking',scheduled_check_in:start,scheduled_check_out:end});
const blocks = [
 booking('0','2026-12-28T12:00:00+07:00','2026-12-28T18:00:00+07:00'),
 booking('0','2026-12-28T11:00:00+07:00','2026-12-28T12:00:00+07:00'),
 booking('1','2026-12-28T07:00:00+07:00','2026-12-28T10:00:00+07:00'),
 {...booking('4',null,null),status:'check_in'},
 booking('5','invalid','2026-12-28T18:00:00+07:00'),
];
assert.equal(dashboardRoomSlots(slotRooms,types,blocks,now,false),null);
assert.deepEqual(dashboardRoomSlots(slotRooms,types,blocks,now,true)[0].slots.map(x=>[x.roomNumber,x.nextAt]),[['01',Date.parse('2026-12-28T11:00:00+07:00')],['03',null]]);
assert.deepEqual(dailyTransactionProgress('weekday',4,4,2),{target:20,actual:10,percentage:50});
assert.deepEqual(dailyTransactionProgress('weekend',12,12,6),{target:30,actual:30,percentage:100});
assert.deepEqual(dailyTransactionProgress('weekend',20,11,1),{target:30,actual:32,percentage:107});
assert.equal(dailyTransactionProgress(null,4,4,2).percentage,null);
assert.equal(dailyTransactionProgress('weekday',4,null,2).actual,null);
assert.match(route,/\.is\('scheduled_check_in',null\)[\s\S]*?\.gte\('started_at'/);
assert.match(route,/\.not\('scheduled_check_in','is',null\)[\s\S]*?\.gte\('created_at'/);
assert.match(route,/get_operational_day_mode/);
assert.match(route,/classifyGuestVisitsToday\(rows, hariAktivitas\)/);
assert.match(route,/aria-label="Kamar siap disewa menurut tipe"/);
assert.match(route,/hideCloseButton className="db-kpi-popup/);
console.log('Dashboard slot, visit drilldown, season and transaction target: PASS');

const superiorRooms = [
  {id:'sa',room_number:'11',room_type_id:'1',active:true,status:'ready'},
  {id:'sb1',room_number:'03',room_type_id:'2',active:true,status:'ready'},
  {id:'sb2',room_number:'04',room_type_id:'2',active:true,status:'ready'},
  {id:'sb3',room_number:'05',room_type_id:'2',active:true,status:'cleaning'},
];
const grouped = dashboardRoomSlots(superiorRooms,types,[],now,true);
assert.deepEqual(grouped.map(x=>[x.label,x.slots.length]),[['Standard',0],['Superior',3],['Deluxe',0]]);
assert.deepEqual(grouped[1].slots.map(x=>[x.roomNumber,x.roomType]),[['03','Superior B'],['04','Superior B'],['11','Superior A']]);
assert.match(route,/dashboardRoomTypeLabels\.map/);
assert.match(route,/slots \? slots\.length : '—'/);
assert.match(route,/roomSlotType === "Superior" && <td>\{slot.roomType\}/);
assert.match(css,/\.db-season-line\s*\{[^}]*justify-content:flex-end/);
assert.match(route,/className="db-season-wordmark">WEEK/);
console.log('Three grouped room tiles, subtype detail and season wordmark: PASS');

assert.match(route,/className="db-kpi-heading db-activity-heading">[\s\S]*?<h2>Rincian Aktivitas Hari Ini<\/h2>\s*<div className="db-season-line"[\s\S]*?<\/header>\s*<div className="db-activity-main db-transactions-main">\s*\{transactionPercentage/);
assert.match(css,/\.db-transactions-main\s*\{[^}]*justify-content:center/);
assert.match(css,/\.db-season-line\s*\{[^}]*margin-inline-start:auto/);
assert.doesNotMatch(css,/\.db-season-line\s*\{[^}]*position:absolute/);
assert.doesNotMatch(css,/\.db-transactions-main\s*\{[^}]*padding-inline-start/);
assert.doesNotMatch(css,/\.db-transactions-main \.db-occupancy-count\s*\{[^}]*padding-top/);
assert.match(css,/\.db-occupancy-main \.db-occupancy-ring\s*\{\s*width: var\(--db-kpi-ring-size\); height: var\(--db-kpi-ring-size\)/);
assert.match(css,/\.db-transactions-main \.db-occupancy-ring\s*\{\s*width:var\(--db-kpi-ring-size\); height:var\(--db-kpi-ring-size\)/);
assert.match(css,/\.db-activity-splits > button > b\s*\{ color:var\(--foreground\)/);
assert.match(css,/\.db-season-wordmark\s*\{[^}]*text-shadow:/);
console.log('Matched ring dimensions, centered group, header season and guest color: PASS');

for (const [percent, color] of [[0,'#ef4444'],[12.5,'#f45c2d'],[25,'#f97316'],[50,'#facc15'],[75,'#84cc16'],[100,'#35c77b'],[101,'#7cff00'],[150,'#7cff00']]) {
  assert.equal(transactionProgressColor(percent),color);
}
assert.equal(transactionProgressColor(-5),'#ef4444');
assert.match(route,/isTarget \? transactionProgressColor\(percentage\) : percentage >= 80/);
assert.match(route,/stroke=\{emptyTarget \? color : "var\(--secondary\)"\}/);
assert.match(route,/Math\.min\(100,percentage\)/);
assert.match(css,/\.db-season-wordmark\s*\{[^}]*font-size:13px/);
assert.match(css,/\.db-season-wordmark\s*\{\s*font-size:10px; letter-spacing/);
assert.match(css,/\.db-season-wordmark\s*\{\s*font-size:9px/);
console.log('Continuous target-ring colors, zero/overflow behavior and compact season label: PASS');
