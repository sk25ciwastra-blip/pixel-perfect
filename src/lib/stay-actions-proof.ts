import { generateMasterSupplementPdf } from './payment-proof-master-a5';
import { paymentProofFilename } from './payment-confirmation-filename';
import { supabase } from '@/integrations/supabase/client';
import { loadPaymentConfirmation, revalidatePaymentConfirmation } from './payment-confirmation-data';
import { loadConfirmationPdfAssets } from './payment-confirmation-assets';
type Result={payment_ids:unknown[];total:number;move_fee:number;extend_fee:number;guest_fee:number;new_deadline:string;old_deadline:string;guest_count:number};
export async function downloadStayActionsProof(transactionId:string,transactionNumber:string,result:Result){
 const ids=result.payment_ids;
 if(ids.length<1||ids.length>6||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id)))throw Error('Referensi pembayaran tindakan tidak lengkap.');
 const data=await loadPaymentConfirmation(transactionId,supabase);
 if(data.transactionNumber!==transactionNumber)throw Error('Identitas transaksi tidak sesuai.');
 const history=ids.map(id=>{
   const p=data.history.find(h=>h.id===id&&h.type==='payment');
   if(!p||!p.chargeEventId||!p.chargeKind||!Number.isSafeInteger(p.amount)||p.amount<=0)throw Error('Pembayaran tindakan tidak ditemukan.');
   return p;
 });
 const kinds=[['extend','Extend',result.extend_fee],['room_transfer','Pindah kamar',result.move_fee],['extra_guest','Tambah tamu',result.guest_fee]] as const;
 const events=new Set(history.map(p=>p.chargeEventId));
 if(data.history.some(p=>p.type==='payment'&&events.has(p.chargeEventId)&&!ids.includes(p.id))||history.some(p=>!kinds.some(k=>k[0]===p.chargeKind))||kinds.some(k=>history.filter(p=>p.chargeKind===k[0]).reduce((n,p)=>n+p.amount,0)!==k[2])||history.reduce((n,p)=>n+p.amount,0)!==result.total)throw Error('Rincian tindakan tidak cocok dengan ledger resmi.');
 const assets=await loadConfirmationPdfAssets();
 const bytes=await generateMasterSupplementPdf(data,{code:'TM',title:'BUKTI PEMBAYARAN TINDAKAN MENGINAP',section:'Rincian tindakan',details:[['Jumlah tamu',String(result.guest_count)]],costs:kinds.filter(k=>k[2]>0).map(k=>[k[1],k[2]]),history,chargeTotal:result.total},assets.logoPng,assets.fontBytes);
 await revalidatePaymentConfirmation(data,supabase);
 const url=URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer],{type:'application/pdf'}));
 const a=document.createElement('a');a.href=url;a.download=paymentProofFilename(data,'TM','pdf',ids as string[]);document.body.appendChild(a);try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
}
