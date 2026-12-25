import type { SupabaseClient } from '@supabase/supabase-js';

export type ReceiptPaymentRow = {
  id: string; transaction_id: string; method: string; amount: number; kind: string;
  created_at: string; recorded_by: string; charge_event_id: string | null;
};
export type ReceiptPaymentGroup = { anchor: string; paymentIds: string[] };
export type PaymentBatch = { payment_ids: unknown; transaction_id: string };
export type ChargeGroup = { id: string; transaction_id: string; amount: number };

// Input rows must be ordered exactly as the immutable receipt history (time,
// then UUID). Only the final row can include all earlier members in its snapshot.
export function groupReceiptPayments(rows: readonly ReceiptPaymentRow[], batches: readonly PaymentBatch[], charges: readonly ChargeGroup[]): ReceiptPaymentGroup[] {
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
  for (const b of batches) {
    if (!Array.isArray(b.payment_ids) || !b.payment_ids.every(id=>typeof id==='string')) throw Error('Batch pembayaran tidak valid.');
    if (!b.payment_ids.length) continue;
    if (b.payment_ids.some(id=>byId.get(id)?.transaction_id!==b.transaction_id || byId.get(id)?.charge_event_id)) throw Error('Batch pembayaran tidak cocok dengan transaksi.');
    add(b.payment_ids);
  }
  for (const charge of charges) {
    const ids=rows.filter(p=>p.charge_event_id===charge.id).map(p=>p.id);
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
      const result=await client.from('finance_charge_events').select('id,transaction_id,amount').eq('transaction_id',transactionId).order('id',{ascending:true}).range(offset,offset+199);
      if(result.error||!result.data)throw Error('Referensi biaya tambahan belum dapat diverifikasi.');
      charges.push(...result.data as ChargeGroup[]);
      if(result.data.length<200)break;
    }
  }
  const groups=groupReceiptPayments(rows,batches,charges).filter(g=>g.paymentIds.some(id=>selected.includes(id)));
  if(selected.some(id=>!groups.some(g=>g.paymentIds.includes(id))))throw Error('Kelompok pembayaran tidak lengkap.');
  return {groups,rows};
}
