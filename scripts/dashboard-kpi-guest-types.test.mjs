import assert from 'node:assert/strict';
import { wibDayBounds, countGuestVisitsToday, stayActivityTotals, unoccupiedRoomsByType } from '../src/lib/dashboard-stay-activity.ts';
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
const occupancy = route.slice(route.indexOf('<div className="db-occupancy-main">'), route.indexOf('aria-label="Kamar tidak terisi menurut tipe'));
assert.ok(occupancy.indexOf('<OccupancyRing') < occupancy.indexOf('className="db-occupancy-count"'));
assert.ok(occupancy.includes('db-occupancy-capacity') && occupancy.includes('Jumlah kamar'));
assert.match(route, /className="db-activity-main">\s*<strong className="db-activity-total/);
assert.match(css, /\.db-occupancy-main, \.db-activity-main\s*\{[^}]*justify-content: center;/);
assert.match(css, /\.db-activity-main\s*\{[^}]*text-align: center;/);
console.log('Dashboard centered KPI layout contract: PASS');
