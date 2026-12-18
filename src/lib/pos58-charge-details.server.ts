import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

type Obj = Record<string, unknown>;
const record = (v: unknown): Obj | null => v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : null;
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 999999999;
const validText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 96 && !/[\p{C}\p{Zl}\p{Zp}<>]/u.test(v) && v.trim() !== '-';
const instant = (v:unknown):v is string => typeof v==='string' && Number.isFinite(Date.parse(v));
const missing = ():never => { throw new Error('Rincian riwayat pembayaran belum dapat diverifikasi. Struk tidak dikirim; gunakan permintaan yang sama setelah diperiksa.'); };

async function eventRoom(client: SupabaseClient<Database>, roomId:string,group:string) {
      const x=await client.from('rooms').select('id,room_number,room_type_id').eq('id',roomId).maybeSingle();
      if(x.error||!x.data||x.data.id!==roomId||!validText(x.data.room_number)||!uuid(x.data.room_type_id))return missing();
      const type=await client.from('room_types').select('id,name,pricing_group').eq('id',x.data.room_type_id).maybeSingle();
      if(type.error||!type.data||type.data.id!==x.data.room_type_id||!validText(type.data.name)||type.data.pricing_group!==group)return missing();
      return {number:x.data.room_number,type:type.data.name};
}

// A legacy receipt may have been issued only after a room move. For the
// original, non-charge payment use the source of the first later transfer.
// No edits to the stored snapshot, and never use transactions.room_id today.
export async function withVerifiedPos58OriginalRoom(bound:Obj,client:SupabaseClient<Database>):Promise<Obj>{
  const snap=record(bound['receipt_snapshot']), c=record(snap?.['current_payment']);
  if(!snap||!c||c['charge_kind']||!integer(snap['room_transfer_charge'])||snap['room_transfer_charge']===0)return bound;
  if(!uuid(bound['payment_id'])||!integer(c['amount'])||!instant(c['created_at']))return missing();
  const p=await client.from('payments').select('id,transaction_id,charge_event_id,amount,method,created_at').eq('id',bound['payment_id']).maybeSingle();
  if(p.error||!p.data||p.data.id!==bound['payment_id']||!uuid(p.data.transaction_id)||p.data.charge_event_id!==null||
    p.data.amount!==c['amount']||p.data.method!==c['method']||Date.parse(p.data.created_at)!==Date.parse(c['created_at']))return missing();
  const r=await client.from('room_transfer_events').select('transaction_id,transaction_number,created_at,source_room_id,source_group').eq('transaction_id',p.data.transaction_id).gt('created_at',p.data.created_at).order('created_at',{ascending:true}).limit(2);
  if(r.error||!r.data)return missing();
  if(!r.data.length)return bound; // payment made after the last transfer
  const first=r.data[0]!;
  if(first.transaction_id!==p.data.transaction_id||first.transaction_number!==bound['transaction_number']||!uuid(first.source_room_id)||
    !instant(first.created_at)||Date.parse(first.created_at)<=Date.parse(p.data.created_at)||
    (r.data[1]&&Date.parse(first.created_at)===Date.parse(r.data[1].created_at)))return missing();
  const original=await eventRoom(client,first.source_room_id,first.source_group);
  return {...bound,receipt_snapshot:{...snap,verified_room_at_payment:original}};
}

// Only invoked by a server handler after prepare_receipt_gdi has authorized the
// exact payment, operator and terminal. The service client is read-only here:
// stay_time_actions has no authenticated SELECT grant (LIVE), and charge events
// may belong to another receptionist. No caller-provided event IDs are accepted.
// Preserve the financial snapshot/hash; append only validated presentation data.
export async function withVerifiedPos58ChargeDetails(bound: Obj, client: SupabaseClient<Database>): Promise<Obj> {
  const snap = record(bound['receipt_snapshot']), c = record(snap?.['current_payment']);
  const kind = c?.['charge_kind'];
  if (!kind) return bound;
  if (!snap || !c || !['room_transfer','extra_guest','extend','overtime'].includes(String(kind)) ||
      !uuid(bound['payment_id']) || !integer(c['amount']) || c['amount'] <= 0) return missing();
  const paymentId=bound['payment_id'];
  const p=await client.from('payments').select('id,transaction_id,charge_event_id,amount,method,created_at').eq('id',paymentId).maybeSingle();
  if(p.error||!p.data||p.data.id!==paymentId||!uuid(p.data.charge_event_id)||!uuid(p.data.transaction_id)||
    p.data.amount!==c['amount']||p.data.method!==c['method']||!instant(c['created_at'])||
    Date.parse(p.data.created_at)!==Date.parse(c['created_at']))return missing();
  const txId=p.data.transaction_id, eventId=p.data.charge_event_id;
  const ledger=await client.from('finance_charge_events').select('id,transaction_id,kind,amount').eq('id',eventId).eq('transaction_id',txId).maybeSingle();
  if(ledger.error||!ledger.data||ledger.data.id!==eventId||ledger.data.transaction_id!==txId||ledger.data.kind!==kind||
    !integer(ledger.data.amount)||ledger.data.amount<p.data.amount)return missing();
  const total=ledger.data.amount;
  // Every operational event must explicitly list this payment, use the same
  // transaction number, and match the exact financial charge (incl. split pay).
  const matches=(e:{transaction_id:string;transaction_number:string;charge_event_id:string|null;charge_amount:number;payment_ids:unknown})=>
    e.transaction_id===txId&&e.transaction_number===bound['transaction_number']&&e.charge_event_id===eventId&&
    e.charge_amount===total&&Array.isArray(e.payment_ids)&&e.payment_ids.filter(id=>id===paymentId).length===1;
  let details:Obj;
  if(kind==='room_transfer'){
    const r=await client.from('room_transfer_events').select('transaction_id,transaction_number,charge_event_id,charge_amount,payment_ids,source_room_id,target_room_id,source_group,target_group').eq('charge_event_id',eventId).eq('transaction_id',txId).maybeSingle();
    if(r.error||!r.data||!matches(r.data)||!uuid(r.data.source_room_id)||!uuid(r.data.target_room_id)||r.data.source_room_id===r.data.target_room_id)return missing();
    const [source,target]=await Promise.all([eventRoom(client,r.data.source_room_id,r.data.source_group),eventRoom(client,r.data.target_room_id,r.data.target_group)]);
    details={kind,event_amount:total,source_room:source.number,source_type:source.type,target_room:target.number,target_type:target.type};
  }else if(kind==='extra_guest'){
    const r=await client.from('transaction_extra_guest_events').select('transaction_id,transaction_number,charge_event_id,charge_amount,payment_ids,previous_guest_count,added_count,current_guest_count').eq('charge_event_id',eventId).eq('transaction_id',txId).maybeSingle();
    if(r.error||!r.data||!matches(r.data))return missing();
    const {previous_guest_count:previous,added_count:added,current_guest_count:current}=r.data;
    if(![previous,added,current].every(v=>integer(v)&&v>=1&&v<=1000)||previous+added!==current)return missing();
    details={kind,event_amount:total,previous_guest_count:previous,added_count:added,current_guest_count:current};
  }else{
    const r=await client.from('stay_time_actions').select('transaction_id,transaction_number,charge_event_id,charge_amount,payment_ids,kind,deadline_before,deadline_after,hours_billed,package_id').eq('charge_event_id',eventId).eq('transaction_id',txId).maybeSingle();
    if(r.error||!r.data||!matches(r.data)||r.data.kind!==kind||!instant(r.data.deadline_before)||!instant(r.data.deadline_after))return missing();
    const before=new Date(r.data.deadline_before).toISOString(),after=new Date(r.data.deadline_after).toISOString();
    if(kind==='extend'){
      if(Date.parse(after)<=Date.parse(before)||!uuid(r.data.package_id))return missing();
      const pack=await client.from('packages').select('id,name').eq('id',r.data.package_id).maybeSingle();
      if(pack.error||!pack.data||pack.data.id!==r.data.package_id||!validText(pack.data.name))return missing();
      details={kind,event_amount:total,extend_package:pack.data.name,deadline_before:before,deadline_after:after};
    }else{
      const hours=r.data.hours_billed,rate=total/hours;
      if(!integer(hours)||hours<1||hours>1000||!integer(rate)||rate<1||
        Date.parse(c['created_at'])<Date.parse(before)||Date.parse(before)!==Date.parse(after))return missing();
      details={kind,event_amount:total,deadline_before:before,hours_billed:hours,hourly_rate:rate};
    }
  }
  return {...bound,receipt_snapshot:{...snap,verified_charge_details:details}};
}
