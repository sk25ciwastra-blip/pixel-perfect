import {test,expect} from 'bun:test';
import {dashboardFnbCounts,dashboardFnbStage,fnbPaidTurnover,fnbWibDate} from '../src/lib/dashboard-fnb-summary';
const day='2026-12-31';
test('incoming combines unmet payment and received; active stages persist across midnight, complete uses completion event WIB',()=>{
 const orders=[
 {status:'WAITING_PAYMENT',events:[]},{status:'RECEIVED',events:[]},{status:'PREPARING',events:[]},{status:'READY',events:[]},
 {status:'COMPLETE',events:[{status:'COMPLETE',occurred_at:'2026-12-30T17:00:00Z'}]},
 {status:'COMPLETE',events:[{status:'COMPLETE',occurred_at:'2026-12-30T16:59:59Z'}]},
 {status:'CANCELLED',events:[]}
 ] as const;
 expect(dashboardFnbCounts(orders.map(o=>({...o,events:[...o.events]})),day)).toEqual({counts:{incoming:2,preparing:1,ready:1,complete:1},historyLimited:false});
 expect(fnbWibDate('2026-12-30T17:00:00Z')).toBe(day);
 expect(dashboardFnbStage({status:'COMPLETE',events:[]},day)).toBeNull();
});
test('terminal history cap warns; paid report only, rejects wrong date, duplicate and missing values',()=>{
 expect(dashboardFnbCounts(Array.from({length:100},()=>({status:'CANCELLED',events:[]})),day).historyLimited).toBe(true);
 const sale={order_id:'uuid-one',method:'CASH',total:24000,paid_at:'2026-12-30T17:00:00Z'};
 expect(fnbPaidTurnover({date:day,sales:[sale,{...sale,order_id:'uuid-two',method:'QRIS',total:11000}]},day)).toBe(35000);
 expect(fnbPaidTurnover({date:day,sales:[]},day)).toBe(0);
 expect(()=>fnbPaidTurnover({date:day,sales:[sale,sale]},day)).toThrow();
 expect(()=>fnbPaidTurnover({date:'2027-01-01',sales:[]},day)).toThrow();
 expect(()=>fnbPaidTurnover({date:day,sales:[{...sale,paid_at:null}]},day)).toThrow();
});
