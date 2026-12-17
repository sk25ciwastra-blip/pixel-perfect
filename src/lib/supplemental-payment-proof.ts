import type { ConfirmationDocument } from './payment-confirmation-actions';
export type SupplementalKind = 'room_transfer' | 'extra_guest' | 'extend' | 'overtime';
export type SupplementalProof = {transactionId:string; transactionNumber:string; paymentIds:string[]; kind:SupplementalKind; chargeTotal:number};
export const supplementalLabels:Record<SupplementalKind,string> = {room_transfer:'Pindah Kamar',extra_guest:'Tambah Tamu',extend:'Extend',overtime:'Overtime'};
export function selectSupplementalPayments(data:ConfirmationDocument,input:SupplementalProof) {
  if(data.transactionId!==input.transactionId || data.transactionNumber!==input.transactionNumber ||
    !Number.isSafeInteger(input.chargeTotal)||input.chargeTotal<=0 || input.paymentIds.length<1 || input.paymentIds.length>2 ||
    new Set(input.paymentIds).size!==input.paymentIds.length) throw Error('Referensi bukti tambahan tidak lengkap.');
  const payments=input.paymentIds.map(id=>{
    const rows=data.history.filter(p=>p.id===id&&p.type==='payment');
    const p=rows[0];
    if(rows.length!==1||!p||p.chargeKind!==input.kind||!p.chargeEventId||!Number.isSafeInteger(p.amount)||p.amount<=0)
      throw Error('Pembayaran tambahan tidak cocok dengan ledger resmi.');
    return p;
  });
  const event=payments[0]!.chargeEventId;
  const all=data.history.filter(p=>p.type==='payment'&&p.chargeEventId===event);
  if(payments.some(p=>p.chargeEventId!==event)||all.length!==payments.length||
    payments.reduce((sum,p)=>sum+p.amount,0)!==input.chargeTotal)
      throw Error('Rincian pembayaran tambahan belum lengkap atau tidak sesuai.');
  return payments;
}
