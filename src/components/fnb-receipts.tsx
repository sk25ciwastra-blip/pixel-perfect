import {useRef,useState} from 'react';
import {fnbCall,money,errorMessage} from '@/lib/fnb-guest';
type Receipt={transaction_number:string;room_number:string;items:{name:string;price:number;quantity:number}[];total:number;payment_method:string;paid_at:string;paid_by_name:string;note:string};
const btn='rounded-lg border border-[var(--premium-line)] px-3 py-2 text-sm font-semibold disabled:opacity-50';
export function FnbReceiptActions({orderId}:{orderId:string}){
 const [receipt,setReceipt]=useState<Receipt|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 async function load(){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{setReceipt(await fnbCall<Receipt>('fnb_receipt_data',{_order:orderId}));}catch(e){setError(errorMessage(e));}finally{lock.current=false;setBusy(false);}}
 return <div className="space-y-2"><button className={btn} disabled={busy} onClick={()=>void load()}>Lihat Bukti F&B</button>
 {receipt&&<div className="rounded-lg border border-[var(--premium-line)] p-3 space-y-2"><strong>{receipt.transaction_number} · Kamar {receipt.room_number}</strong><ul className="text-sm">{receipt.items.map((i,n)=><li className="flex justify-between gap-2" key={n}><span>{i.quantity} × {i.name}</span><span>{money(i.price*i.quantity)}</span></li>)}</ul><p className="font-semibold">{money(receipt.total)} · {receipt.payment_method} · LUNAS</p><p className="text-xs">{new Date(receipt.paid_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB · {receipt.paid_by_name}</p>
 {receipt.note&&<p className="text-sm break-words">Catatan: {receipt.note}</p>}
 <p className="text-xs">Cetak fisik F&B menunggu verifikasi Pendamping POS58.</p><button className={btn} onClick={()=>setReceipt(null)}>Tutup</button></div>}
 {error&&<p role="alert" className="text-sm">{error}</p>}</div>;
}
