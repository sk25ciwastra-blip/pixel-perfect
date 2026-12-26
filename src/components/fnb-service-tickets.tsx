import {useCallback,useEffect,useRef,useState} from 'react';
import {fnbCall,errorMessage} from '@/lib/fnb-guest';
import {downloadFnbServicePhysical} from '@/lib/fnb-pos58.functions';
import {pos58GdiRoute,selectPos58Inbox} from '@/lib/pos58-official-download';
import {usePremiumConfirmation} from '@/components/premium-confirmation';
export type ServiceKind='KITCHEN'|'DELIVERY';
type Ticket={id:string;kind:ServiceKind;transaction_number:string;prepared:boolean};
export const servicePhysicalEnabled=()=>import.meta.env['VITE_POS58_FNB_PHYSICAL_ENABLED']==='true'&&pos58GdiRoute()==='physical';
export async function fetchServiceTickets(orderId:string){return fnbCall<Ticket[]>('fnb_service_tickets',{_order:orderId});}
export async function sendServiceTicket(orderId:string,ticket:Ticket,requestKey:string=ticket.id,copy=false){
 if(!servicePhysicalEnabled())throw Error('Cetak fisik F&B belum diaktifkan atau terminal tidak mendukung.');
 const inbox=await selectPos58Inbox();
 const result=await downloadFnbServicePhysical({data:{orderId,requestKey,kind:ticket.kind,copy}});
 const handle=await inbox.getFileHandle('baturaden-struk-resmi-'+requestKey+'.pos58',{create:true});
 const writer=await handle.createWritable();
 try{await writer.write(result.contents);await writer.close();}catch(e){await writer.abort();throw e;}
}
export async function autoServiceTicket(orderId:string,kind:ServiceKind){
 if(!servicePhysicalEnabled())return 'Tiket tersimpan; cetak fisik belum aktif pada terminal ini.';
 const ticket=(await fetchServiceTickets(orderId)).find(t=>t.kind===kind);
 if(!ticket)throw Error('Tiket belum tersedia; muat ulang antrean.');
 // Do not issue a second ordinal automatically, even after an interrupted browser.
 if(ticket.prepared)return 'Tiket sudah memiliki permintaan cetak. Periksa Pendamping POS58.';
 await sendServiceTicket(orderId,ticket);
 return 'Tiket dikirim ke unduhan. Periksa Pendamping POS58 dan hasil fisik.';
}
const btn='rounded-lg border border-[var(--premium-line)] px-3 py-2 text-sm font-semibold disabled:opacity-50';
const labels:Record<ServiceKind,string>={KITCHEN:'Tiket dapur',DELIVERY:'Struk pengantaran'};
export function FnbServiceTickets({orderId,revision}:{orderId:string;revision:string}){
 const [tickets,setTickets]=useState<Ticket[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const lock=useRef(false),generation=useRef(0);
 const confirm=usePremiumConfirmation();
 const refresh=useCallback(async()=>{const g=++generation.current;try{const list=await fetchServiceTickets(orderId);if(g===generation.current){setTickets(list);setError('');}}catch(e){if(g===generation.current){setTickets([]);setError(errorMessage(e));}}},[orderId]);
 useEffect(()=>{void refresh();return()=>{generation.current++;};},[refresh,revision]);
 async function issue(t:Ticket,copy:boolean){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  const storageKey='b25-fnb-service-copy:'+t.id;
  try{
   let id=t.id;
   if(copy){
    const saved=sessionStorage.getItem(storageKey);
    if(saved)id=saved;
    else{
     if(await confirm({title:'Cetak salinan?',description:'Periksa hasil fisik dan antrean terlebih dahulu. Salinan bukan pembayaran tambahan.',confirmLabel:'Cetak salinan',cancelLabel:'Batal'})===null)return;
     id=crypto.randomUUID();sessionStorage.setItem(storageKey,id);
    }
   }
   await sendServiceTicket(orderId,t,id,copy);
   if(copy)sessionStorage.removeItem(storageKey);
   await refresh();setNotice('Paket dikirim ke unduhan; periksa hasil fisik. Jangan ulangi konfirmasi pembayaran.');
  }catch(e){setError(errorMessage(e));}finally{lock.current=false;setBusy(false);}
 }
 return <div className="space-y-2">
  {tickets.length>0&&<strong className="text-sm">{tickets[0]?.transaction_number}</strong>}
  {tickets.map(t=><div key={t.id} className="flex flex-wrap items-center gap-2 text-xs">
   <span>{labels[t.kind]} · {t.prepared?'permintaan tersimpan (hasil fisik belum dipastikan)':'menunggu dikirim'}</span>
   <button className={btn} disabled={busy||!servicePhysicalEnabled()} onClick={()=>void issue(t,false)}>{t.prepared?'Kirim ulang permintaan yang sama':'Kirim ke printer'}</button>
   {t.prepared&&<button className={btn} disabled={busy||!servicePhysicalEnabled()} onClick={()=>void issue(t,true)}>Cetak salinan</button>}
  </div>)}
  {notice&&<p role="status" className="text-xs">{notice}</p>}
  {error&&<p role="alert" className="text-xs">{error}</p>}
 </div>;
}
