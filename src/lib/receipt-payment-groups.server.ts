import type { SupabaseClient } from '@supabase/supabase-js';

export type ReceiptPaymentRow = {
  id: string; transaction_id: string; method: string; amount: number; kind: string;
  created_at: string; recorded_by: string; charge_event_id: string | null;
};
export type StayActionBatch = {
  request_id: string; transaction_id: string; payment_ids: string[];
  room_id: string; target_room_id: string | null; package_id: string | null; add_count: number;
  guest_count: number; old_deadline: string; new_deadline: string;
  move_fee: number; extend_fee: number; guest_fee: number; total: number;
};
export type ReceiptPaymentGroup = { anchor: string; paymentIds: string[]; stay?: StayActionBatch };
export type PaymentBatch = { payment_ids: unknown; transaction_id: string };
export type ChargeGroup = { id: string; transaction_id: string; amount: number; kind?: string };

// Input rows must be ordered exactly as the immutable receipt history (time,
// then UUID). Only the final row can include all earlier members in its snapshot.
export function groupReceiptPayments(rows: readonly ReceiptPaymentRow[], batches: readonly PaymentBatch[], charges: readonly ChargeGroup[], stays: readonly StayActionBatch[] = []): ReceiptPaymentGroup[] {
  const byId = new Map(rows.map(p => [p.id, p]));
  const claimed = new Set<string>();
  const groups: ReceiptPaymentGroup[] = [];
  const add = (ids: string[], total?: number) => {
    const members = rows.filter(p => ids.includes(p.id));
    if (!ids.length || ids.length > 2 || new Set(ids).size !== ids.length || members.length !== ids.length ||
      members.some(p => claimed.has(p.id) || !Number.isSafeInteger(p.amount) || p.amount <= 0 ||
        p.transaction_id !== members[0]!.transaction_id || p.kind !== members[0]!.kind ||
        p.recorded_by !== members[0]!.recorded_by || p.charge_event_id !== members[0]!.charge_event_id ||
        !['Cash','QRIS','Transfer'].includes(p.method)) || new Set(members.map(p=>p.method)).size !== members.length ||
      (total !== undefined && members.reduce((sum,p)=>sum+p.amount,0) !== total)) {
      throw Error('Kelompok pembayaran tidak dapat diverifikasi.');
    }
    const paymentIds = members.map(p=>p.id);
    paymentIds.forEach(id=>claimed.add(id));
    groups.push({anchor:paymentIds.at(-1)!,paymentIds});
  };
  // One Tindakan Menginap confirmation with several actions is one receipt.
  // Membership comes only from the server batch record; equal timestamps are
  // never accepted as proof. A single-action batch keeps its existing receipt.
  for (const s of stays) {
    const ids = s.payment_ids;
    const actions = (s.target_room_id ? 1 : 0) + (s.package_id ? 1 : 0) + (s.add_count > 0 ? 1 : 0);
    if (!ids.length || actions < 2) continue;
    const members = rows.filter(p => ids.includes(p.id));
    const events = new Set(members.map(p => p.charge_event_id));
    if (ids.length > 6 || new Set(ids).size !== ids.length || members.length !== ids.length || events.size > 3 ||
      ![s.move_fee, s.extend_fee, s.guest_fee, s.total].every(n => Number.isSafeInteger(n) && n >= 0) ||
      s.total !== s.move_fee + s.extend_fee + s.guest_fee ||
      members.reduce((sum, p) => sum + p.amount, 0) !== s.total ||
      members.some(p => claimed.has(p.id) || !p.charge_event_id || p.transaction_id !== s.transaction_id ||
        !Number.isSafeInteger(p.amount) || p.amount <= 0 || !['Cash','QRIS','Transfer'].includes(p.method) ||
        p.recorded_by !== members[0]!.recorded_by || Date.parse(p.created_at) !== Date.parse(members[0]!.created_at)) ||
      [...events].some(id => {
        const charge = charges.find(c => c.id === id);
        const all = rows.filter(p => p.charge_event_id === id);
        return !charge || charge.transaction_id !== s.transaction_id || all.some(p => !ids.includes(p.id)) ||
          all.reduce((sum, p) => sum + p.amount, 0) !== charge.amount;
      })) {
      throw Error('Kelompok Tindakan Menginap tidak dapat diverifikasi.');
    }
    const paymentIds = members.map(p => p.id);
    paymentIds.forEach(id => claimed.add(id));
    groups.push({anchor: paymentIds.at(-1)!, paymentIds, stay: s});
  }
  for (const b of batches) {
    if (!Array.isArray(b.payment_ids) || !b.payment_ids.every(id=>typeof id==='string')) throw Error('Batch pembayaran tidak valid.');
    if (!b.payment_ids.length) continue;
    if (b.payment_ids.some(id=>byId.get(id)?.transaction_id!==b.transaction_id || byId.get(id)?.charge_event_id)) throw Error('Batch pembayaran tidak cocok dengan transaksi.');
    add(b.payment_ids);
  }
  for (const charge of charges) {
    const ids=rows.filter(p=>p.charge_event_id===charge.id).map(p=>p.id);
    if(ids.length && ids.every(id=>claimed.has(id))) continue;
    if(ids.length) add(ids,charge.amount);
  }
  for(const p of rows) {
    if(claimed.has(p.id)) continue;
    if(p.charge_event_id) throw Error('Referensi biaya tambahan tidak tersedia.');
    add([p.id]);
  }
  const order=new Map(rows.map((p,i)=>[p.id,i]));
  return groups.sort((a,b)=>order.get(a.paymentIds[0]!)!-order.get(b.paymentIds[0]!)!);
}

// User-scoped access to actual payments first. A service-only lookup of batch
// membership is limited to that one verified transaction; no service role
// financial writes, receipt issuance or private-key access in this function.
export async function resolvePaymentReceiptGroups(client: SupabaseClient, selected: readonly string[]) {
  if (!selected.length || selected.length>100 || new Set(selected).size!==selected.length) throw Error('Pilihan pembayaran tidak valid.');
  const selectedRows=await client.from('payments').select('id,transaction_id').in('id', [...selected]);
  if(selectedRows.error || selectedRows.data?.length!==selected.length || new Set(selectedRows.data.map(p=>p.transaction_id)).size!==1) throw Error('Pembayaran tidak tersedia untuk akses ini.');
  const transactionId=selectedRows.data[0]!.transaction_id;
  const rows:ReceiptPaymentRow[]=[];
  for(let offset=0;;offset+=200){
    const result=await client.from('payments').select('id,transaction_id,method,amount,kind,created_at,recorded_by,charge_event_id').eq('transaction_id',transactionId).order('created_at',{ascending:true}).order('id',{ascending:true}).range(offset,offset+199);
    if(result.error||!result.data)throw Error('Riwayat pembayaran belum dapat diverifikasi.');
    rows.push(...result.data as ReceiptPaymentRow[]);
    if(result.data.length<200)break;
  }
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const admin=supabaseAdmin as unknown as SupabaseClient;
  const batches:PaymentBatch[]=[];
  for(let offset=0;;offset+=200){
    const result=await admin.from('finance_payment_batch_idempotency').select('transaction_id,payment_ids').eq('transaction_id',transactionId).order('request_idempotency_key',{ascending:true}).range(offset,offset+199);
    if(result.error||!result.data)throw Error('Identitas batch pembayaran belum dapat diverifikasi.');
    batches.push(...result.data as PaymentBatch[]);
    if(result.data.length<200)break;
  }
  const charges:ChargeGroup[]=[];
  if(rows.some(p=>p.charge_event_id)){
    for(let offset=0;;offset+=200){
      const result=await client.from('finance_charge_events').select('id,transaction_id,amount,kind').eq('transaction_id',transactionId).order('id',{ascending:true}).range(offset,offset+199);
      if(result.error||!result.data)throw Error('Referensi biaya tambahan belum dapat diverifikasi.');
      charges.push(...result.data as ChargeGroup[]);
      if(result.data.length<200)break;
    }
  }
  const stays=rows.some(p=>p.charge_event_id) ? await readStayActionBatches(client,transactionId) : [];
  const groups=groupReceiptPayments(rows,batches,charges,stays).filter(g=>g.paymentIds.some(id=>selected.includes(id)));
  if(selected.some(id=>!groups.some(g=>g.paymentIds.includes(id))))throw Error('Kelompok pembayaran tidak lengkap.');
  return {groups,rows,charges};
}

const uuidText=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const wholeAmount=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=999_999_999;
const instantText=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));

export function parseStayActionBatches(data:unknown,transactionId:string):StayActionBatch[] {
  if(!Array.isArray(data))throw Error('Catatan Tindakan Menginap tidak valid.');
  return data.map(raw=>{
    const b=(raw&&typeof raw==='object'?raw:{}) as Record<string,unknown>;
    const ids=b['payment_ids'];
    const target=b['target_room_id']??null, pack=b['package_id']??null;
    if(!uuidText(b['request_id'])||b['transaction_id']!==transactionId||!Array.isArray(ids)||!ids.every(uuidText)||
      !uuidText(b['room_id'])||(target!==null&&!uuidText(target))||(pack!==null&&!uuidText(pack))||
      !wholeAmount(b['add_count'])||!wholeAmount(b['guest_count'])||!instantText(b['old_deadline'])||!instantText(b['new_deadline'])||
      !wholeAmount(b['move_fee'])||!wholeAmount(b['extend_fee'])||!wholeAmount(b['guest_fee'])||!wholeAmount(b['total']))
      throw Error('Catatan Tindakan Menginap tidak valid.');
    return {request_id:b['request_id'],transaction_id:transactionId,payment_ids:ids.map(id=>id.toLowerCase()),
      room_id:b['room_id'],target_room_id:target,package_id:pack,add_count:b['add_count'],guest_count:b['guest_count'],
      old_deadline:b['old_deadline'],new_deadline:b['new_deadline'],
      move_fee:b['move_fee'],extend_fee:b['extend_fee'],guest_fee:b['guest_fee'],total:b['total']};
  });
}

// Caller-scoped, read-only RPC. Until the Owner activates it, combined actions
// keep one receipt per charge; any other failure stops the receipt.
async function readStayActionBatches(client:SupabaseClient,transactionId:string):Promise<StayActionBatch[]> {
  const rpc=client as unknown as {rpc(name:'read_stay_action_receipt_batches',args:{_transaction_id:string}):Promise<{data:unknown;error:{code?:string}|null}>};
  const result=await rpc.rpc('read_stay_action_receipt_batches',{_transaction_id:transactionId});
  if(result.error){
    if(['PGRST202','42883'].includes(result.error.code??''))return [];
    throw Error('Catatan Tindakan Menginap belum dapat diverifikasi.');
  }
  return parseStayActionBatches(result.data,transactionId);
}
