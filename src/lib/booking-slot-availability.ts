import { isNewYearPricing } from './year-end-pricing.ts';

/** UI-only availability preview. Final room/package eligibility is always
 * revalidated by the existing booking/check-in SQL RPC at submission.
 * Mirrors public.calculate_package_stay_times() for known official time_modes.
 */
export type BookablePackage={
  id:string; active:boolean; name:string;time_mode:string|null;
  duration_minutes:number|null; checkin_start_time:string|null;
  checkin_end_time:string|null; checkout_time:string|null;
};
export type BookableRoom={id:string;active:boolean;status:string;room_type_id:string};
export type RoomBlock={
  room_id:string;status:string;started_at:string|null;ends_at:string|null;
  scheduled_check_in:string|null;scheduled_check_out:string|null;
  demo_archived_at?:string|null;
};
export type StayWindow={startMs:number;endMs:number};
const MINUTE=60_000;
const JAKARTA_OFFSET=7*60*MINUTE;

function minuteOfDay(time:string|null){
  if(!time||!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time))return null;
  const [h=0,m=0]=time.split(':').map(Number);
  return h*60+m;
}
function localMinute(ms:number){
  const date=new Date(ms+JAKARTA_OFFSET);
  return date.getUTCHours()*60+date.getUTCMinutes();
}
function localMidnight(ms:number){
  return Math.floor((ms+JAKARTA_OFFSET)/(24*60*MINUTE))*(24*60*MINUTE)-JAKARTA_OFFSET;
}
function timeInWindow(now:number,start:number,end:number){
  return start<=end ? now>=start&&now<=end : now>=start||now<=end;
}

export function packageStayWindow(pkg:BookablePackage,startMs:number):StayWindow|null{
  if(!pkg.active||!Number.isFinite(startMs))return null;
  const startLocalMin=localMinute(startMs);
  const duration=Number(pkg.duration_minutes);
  const mode=pkg.time_mode;
  const startTime=minuteOfDay(pkg.checkin_start_time);
  const endTime=minuteOfDay(pkg.checkin_end_time);
  const midnight=localMidnight(startMs);
  // New Year check-in windows; full duration remains available across midnight.
  if(isNewYearPricing(startMs)){
    if(duration===240&&!timeInWindow(startLocalMin,240,1260))return null;
    if(duration===360&&!timeInWindow(startLocalMin,300,1140))return null;
  }
  let endMs=NaN;
  if(mode==='duration'||(mode==='duration_midnight_cap'&&[120,240,360].includes(duration)&&isNewYearPricing(startMs))){
    if(!Number.isFinite(duration)||duration<=0)return null;
    endMs=startMs+duration*MINUTE;
  }else if(mode==='duration_midnight_cap'){
    if(!startTime&&startTime!==0)return null;
    if(endTime===null||!Number.isFinite(duration)||duration<=0)return null;
    if(!timeInWindow(startLocalMin,startTime,endTime))return null;
    endMs=Math.min(startMs+duration*MINUTE,midnight+24*60*MINUTE);
  }else if(mode==='fixed_window'){
    const checkout=minuteOfDay(pkg.checkout_time);
    if(startTime===null||endTime===null||checkout===null ||
      !timeInWindow(startLocalMin,startTime,endTime))return null;
    endMs=midnight+checkout*MINUTE;
    if(startTime>endTime){
      if(startLocalMin>=startTime)endMs+=24*60*MINUTE;
    }else if(endMs<=startMs){
      endMs+=24*60*MINUTE;
    }
  }else if(mode==='fixed_days_checkout'){
    const checkout=minuteOfDay(pkg.checkout_time);
    if(checkout===null||duration<=0||duration%1440!==0)return null;
    endMs=midnight+duration*MINUTE+checkout*MINUTE;
  }else return null;
  return Number.isFinite(endMs)&&endMs>startMs?{startMs,endMs}:null;
}
function timestamp(value:string|null|undefined){
  const time=value?Date.parse(value):NaN;
  return Number.isFinite(time)?time:null;
}
export function hasRoomScheduleConflict(roomId:string,slot:StayWindow,transactions:readonly RoomBlock[]){
  return transactions.some(tx=>{
    if(tx.room_id!==roomId||tx.demo_archived_at)return false;
    if(tx.status!=='booking'&&tx.status!=='check_in')return false;
    const start=timestamp(tx.status==='booking'?tx.scheduled_check_in:
      tx.started_at??tx.scheduled_check_in);
    const end=timestamp(tx.status==='booking'?tx.scheduled_check_out:
      tx.ends_at??tx.scheduled_check_out);
    // A broken active record must block, not optimistically offer the room.
    if(start===null||end===null||end<=start)return true;
    return slot.startMs<end&&start<slot.endMs;
  });
}
export function isRoomAvailableForSlot(room:BookableRoom,slot:StayWindow,
  transactions:readonly RoomBlock[],scheduled:boolean){
  if(!room.active||room.status==='maintenance')return false;
  if(!scheduled&&room.status!=='ready')return false;
  if(scheduled&&room.status!=='ready'&&room.status!=='occupied')return false;
  if(hasRoomScheduleConflict(room.id,slot,transactions))return false;
  if(room.status==='occupied'){
    // Future bookings are possible only if an actual active stay has a
    // known checkout before the new requested start.
    const stays=transactions.filter(tx=>tx.room_id===room.id&&
      !tx.demo_archived_at&&tx.status==='check_in');
    if(!stays.length)return false;
    return stays.every(tx=>{
      const end=timestamp(tx.ends_at??tx.scheduled_check_out);
      return end!==null&&end<=slot.startMs;
    });
  }
  return true;
}
export function hasBookablePackage(room:BookableRoom,packages:readonly BookablePackage[],
  startMs:number|null,scheduled:boolean,transactions:readonly RoomBlock[],
  priceFor:(roomTypeId:string,packageId:string)=>number){
  if(startMs===null)return false;
  return packages.some(pkg=>{
    if(priceFor(room.room_type_id,pkg.id)<=0)return false;
    const slot=packageStayWindow(pkg,startMs);
    return !!slot&&isRoomAvailableForSlot(room,slot,transactions,scheduled);
  });
}

/** REVIEW FOUNDATION — never authorizes a write. Only a backend with explicit
 * consent and atomic room lock can enable this preview in a live form.
 * Preserve strict isRoomAvailableForSlot for all current callers. */
export type WalkInPreview =
  | {kind:'blocked';reason:'room_unavailable'|'invalid_package_window'|'unresolved_stay'|'unresolved_booking'|'invalid_schedule'}
  | {kind:'normal';window:StayWindow}
  | {kind:'limited';window:StayWindow;normalEndMs:number;limitingBookingId:string;availableMinutes:number;reducedMinutes:number};
export function previewWalkInBeforeBooking(
  room:BookableRoom,normal:StayWindow|null,transactions:readonly (RoomBlock & {id:string})[],
):WalkInPreview {
  if(!room.active||room.status!=='ready')return {kind:'blocked',reason:'room_unavailable'};
  if(!normal||!Number.isFinite(normal.startMs)||!Number.isFinite(normal.endMs)||normal.endMs<=normal.startMs)
    return {kind:'blocked',reason:'invalid_package_window'};
  let limit:{id:string;start:number}|null=null;
  for(const tx of transactions){
    if(tx.room_id!==room.id||tx.demo_archived_at)continue;
    if(tx.status==='check_in')return {kind:'blocked',reason:'unresolved_stay'};
    if(tx.status!=='booking')continue;
    const start=timestamp(tx.scheduled_check_in),end=timestamp(tx.scheduled_check_out);
    if(start===null||end===null||end<=start||!tx.id)return {kind:'blocked',reason:'invalid_schedule'};
    // A pending booking does not become available simply because its arrival
    // or scheduled checkout passed. Require official resolution first.
    if(start<=normal.startMs)return {kind:'blocked',reason:'unresolved_booking'};
    if(start<normal.endMs && (!limit||start<limit.start||(start===limit.start&&tx.id<limit.id)))limit={id:tx.id,start};
  }
  if(!limit)return {kind:'normal',window:{...normal}};
  return {kind:'limited',window:{startMs:normal.startMs,endMs:limit.start},
    normalEndMs:normal.endMs,limitingBookingId:limit.id,
    availableMinutes:Math.floor((limit.start-normal.startMs)/MINUTE),
    reducedMinutes:Math.ceil((normal.endMs-limit.start)/MINUTE)};
}
