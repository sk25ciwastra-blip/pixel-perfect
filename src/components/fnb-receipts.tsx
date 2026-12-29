import {useRef,useState} from 'react';
import {downloadFnbPhysical} from '@/lib/fnb-pos58.functions';
import {pos58GdiRoute,selectPos58Inbox} from '@/lib/pos58-official-download';
import {usePremiumConfirmation} from '@/components/premium-confirmation';
import {fnbCall,money,errorMessage} from '@/lib/fnb-guest';
type Receipt={transaction_number:string;room_number:string;items:{name:string;price:number;quantity:number}[];total:number;payment_method:string;paid_at:string;paid_by_name:string;note:string;payment_print_count:number;kitchen_print_count:number};
type Kind='PAYMENT'|'KITCHEN';
const enabled=()=>import.meta.env['VITE_POS58_FNB_PHYSICAL_ENABLED']==='true'&&pos58GdiRoute()==='physical';
const btn='rounded-lg border border-[var(--premium-line)] px-3 py-2 text-sm font-semibold disabled:opacity-50';
export function FnbReceiptActions({orderId}:{orderId:string}){
 const [receipt,setReceipt]=useState<Receipt|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 const confirm=usePremiumConfirmation();
 const [notice,setNotice]=useState('');
 async function print(kind:Kind,copy:boolean){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   if(!enabled())throw Error('Cetak fisik POS58 F&B belum tersedia.');
   const current=await fnbCall<Receipt>('fnb_receipt_data',{_order:orderId});setReceipt(current);
   const key='b25-fnb-print:'+orderId+':'+kind;let request=sessionStorage.getItem(key);
   const count=kind==='PAYMENT'?current.payment_print_count:current.kitchen_print_count;
   if(copy||(!request&&count>0)){
    if(await confirm({title:'Cetak salinan F&B?',description:'Periksa hasil fisik dan antrean Pendamping POS58 dahulu. Salinan tidak menambah pembayaran.',confirmLabel:'Cetak Salinan',cancelLabel:'Batal'})===null)return;
    request=null;
   }
   if(!request){request=crypto.randomUUID();sessionStorage.setItem(key,request);}
   const inbox=await selectPos58Inbox();
   const result=await downloadFnbPhysical({data:{orderId,requestKey:request,kind}});
   const handle=await inbox.getFileHandle('baturaden-struk-resmi-'+request+'.pos58',{create:true});
   const writer=await handle.createWritable();
   try{await writer.write(result.contents);await writer.close();}catch(e){await writer.abort();throw e;}
   setNotice('Paket dikirim ke unduhan, belum merupakan bukti cetak fisik. Periksa Pendamping POS58. Gunakan permintaan yang sama jika belum pasti.');
   setReceipt(await fnbCall<Receipt>('fnb_receipt_data',{_order:orderId}));
  }catch(e){setError(errorMessage(e));}finally{lock.current=false;setBusy(false);}
 }
 async function load(){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{setReceipt(await fnbCall<Receipt>('fnb_receipt_data',{_order:orderId}));}catch(e){setError(errorMessage(e));}finally{lock.current=false;setBusy(false);}}
 return <div className="space-y-2"><button className={btn} disabled={busy} onClick={()=>void load()}>Lihat Bukti F&B</button>
 {receipt&&<div className="rounded-lg border border-[var(--premium-line)] p-3 space-y-2"><strong>{receipt.transaction_number} · {receipt.room_number.startsWith('UMUM')?receipt.room_number:'Kamar '+receipt.room_number}</strong><ul className="text-sm">{receipt.items.map((i,n)=><li className="flex justify-between gap-2" key={n}><span>{i.quantity} × {i.name}</span><span>{money(i.price*i.quantity)}</span></li>)}</ul><p className="font-semibold">{money(receipt.total)} · {receipt.payment_method} · LUNAS</p><p className="text-xs">{new Date(receipt.paid_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB · {receipt.paid_by_name}</p>
 {receipt.note&&<p className="text-sm break-words">Catatan: {receipt.note}</p>}
 {!enabled()&&<p className="text-xs">Cetak fisik F&B menunggu verifikasi Pendamping POS58.</p>}
 <div className="flex flex-wrap gap-2">{(['PAYMENT','KITCHEN'] as const).map(kind=><button key={kind} className={btn} disabled={busy||!enabled()} onClick={()=>void print(kind,false)}>{kind==='PAYMENT'?'Cetak / kirim ulang struk':'Cetak / kirim ulang tiket dapur'}</button>)}{(['PAYMENT','KITCHEN'] as const).filter(k=>(k==='PAYMENT'?receipt.payment_print_count:receipt.kitchen_print_count)>0).map(kind=><button key={kind} className={btn} disabled={busy||!enabled()} onClick={()=>void print(kind,true)}>{kind==='PAYMENT'?'Salinan struk':'Salinan tiket'}</button>)}</div><button className={btn} onClick={()=>setReceipt(null)}>Tutup</button></div>}
 {notice&&<p role="status" className="text-xs">{notice}</p>}{error&&<p role="alert" className="text-sm">{error}</p>}</div>;
}
