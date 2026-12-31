import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {BedDouble,ClipboardList,UtensilsCrossed,Minus,Plus,ArrowRight} from 'lucide-react';
import '@/components/check-in-reference.css';
import '@/components/fnb-dashboard-order.css';
import {usePremiumConfirmation} from '@/components/premium-confirmation';
import {PremiumSelect} from '@/components/premium-select';
import {fnbCall,type GuestStaffContext,type GuestStaffDetail} from '@/lib/fnb-guest';
import {FnbReceiptActions} from '@/components/fnb-receipts';
import {FnbServiceTickets,autoServiceTicket,fetchServiceTickets} from '@/components/fnb-service-tickets';
import {FnbGuestPhoto} from '@/components/fnb-guest-photo';
import {rpc} from '@/lib/data-live';
import {HeaderDetail,kelasPopupDetail} from '@/components/detail-premium';
import {FnbProgress,fnbStages,stageOf,stageLabels,stageIcons,progressLabel,type FnbStage} from '@/components/fnb-progress';
import {dashboardFnbStage,fnbWibDate,type DashboardFnbStage} from '@/lib/dashboard-fnb-summary';

type Stay={id:string;room_id:string;room_number:string;guest_name:string;transaction_number:string};
type Menu={id:string;name:string;category:string;price:number;revision:string};
type Status='WAITING_PAYMENT'|'RECEIVED'|'PREPARING'|'READY'|'COMPLETE'|'CANCELLED';
type Order={id:string;own_request_id:string|null;revision:string;room_number:string;current_room:string|null;guest_name:string;note:string;items:{name:string;price:number;quantity:number}[];total:number;status:Status;payment_method:'CASH'|'QRIS'|null;paid_at:string|null;created_at:string;events:{status:Status;actor_name:string;occurred_at:string}[]};
type Context={stays:Stay[];menu:Menu[];orders:Order[]};
type Request={_request_id:string;_transaction_id:string;_room_id:string;_items:{id:string;revision:string;quantity:number;price:number}[];_note:string;_total:number};
const labels:Record<Status,string>={WAITING_PAYMENT:'Menunggu pembayaran',RECEIVED:'Diterima dapur',PREPARING:'Sedang disiapkan',READY:'Siap diantar',COMPLETE:'Selesai',CANCELLED:'Dibatalkan'};
const next:Partial<Record<Status,Status>>={RECEIVED:'PREPARING',PREPARING:'READY',READY:'COMPLETE'};
const money=(n:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
const time=(t:string)=>new Date(t).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'short',timeStyle:'short'});
const field='w-full min-w-0 rounded-md border border-[var(--premium-line)] bg-[var(--premium-surface)] px-3 py-2 text-sm';
const button='rounded-lg border border-[var(--premium-line)] bg-[var(--premium-surface)] px-3 py-2 text-sm font-semibold disabled:opacity-50';
const primary='fnb-buka disabled:opacity-50';
async function call<T>(name:string,args?:Record<string,unknown>):Promise<T>{
 const {data,error}=await rpc(name,args);
 if(error)throw new Error(error.message);
 if(data==null)throw new Error('Data F&B belum dapat dimuat.');
 return data as T;
}
function message(e:unknown){return e instanceof Error?e.message:'Tindakan belum dapat diselesaikan.';}

export function FnbOrders({onClose,onOrderChanged,mode='orders',onNewOrder,onViewAll,initialFilter,dashboardStage,refreshSignal=0}:{onClose?:()=>void;onOrderChanged?:()=>void;mode?:'orders'|'dashboard'|'kitchen';onNewOrder?:()=>void;onViewAll?:(stage:FnbStage|null)=>void;initialFilter?:FnbStage|null|undefined;dashboardStage?:DashboardFnbStage;refreshSignal?:number}={}){
 const confirm=usePremiumConfirmation();
 const [ctx,setCtx]=useState<Context|null>(null);
 const [guestDetails,setGuestDetails]=useState<GuestStaffDetail[]>([]);
 const [serviceReady,setServiceReady]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [stayId,setStayId]=useState('');
 const [quantities,setQuantities]=useState<Record<string,number>>({});
 const [note,setNote]=useState('');
 const [search,setSearch]=useState('');
 const [busy,setBusy]=useState(false);
 const [pending,setPending]=useState<Request|null>(null);
 const [payment,setPayment]=useState<{id:string;method:string;amount:string;confirmed:boolean}|null>(null);
 const [createdOrderId,setCreatedOrderId]=useState<string|null>(null);
 const [view,setView]=useState<'new'|'payment'|'kitchen'|'history'|'all'>(dashboardStage!==undefined||initialFilter!==undefined?'all':'new');
 const [filter,setFilter]=useState<FnbStage|null>(initialFilter??null);
 const [completion,setCompletion]=useState<{id:string;revision:string;delivered:boolean;cashReceived:boolean}|null>(null);
 const [selectedOrder,setSelectedOrder]=useState<string|null>(null);
 const [numbers,setNumbers]=useState<Record<string,string|null>>({});
 const numberCache=useRef<Record<string,string|null>>({}),numberAttempts=useRef(new Map<string,number>());
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{if(mode!=='dashboard'&&!dashboardStage)return;const timer=window.setInterval(()=>setNow(Date.now()),15000);return()=>window.clearInterval(timer);},[mode,dashboardStage]);
 const inFlight=useRef(false), generation=useRef(0), alive=useRef(true);
 const refresh=useCallback(async()=>{
  const sequence=++generation.current;
  try{const data=await call<Context>('fnb_order_context');if(alive.current&&sequence===generation.current){setCtx(data);setError('');
    try{const guest=await fnbCall<GuestStaffContext>('fnb_guest_staff_context');if(alive.current&&sequence===generation.current)setGuestDetails(guest.guest_orders);}
    catch{if(alive.current&&sequence===generation.current)setGuestDetails([]);}
    try{await fetchServiceTickets('00000000-0000-0000-0000-000000000000');if(alive.current&&sequence===generation.current)setServiceReady(true);}
    catch{if(alive.current&&sequence===generation.current)setServiceReady(false);}}}
  catch(e){if(alive.current&&sequence===generation.current){setCtx(null);setError(message(e));}}
 },[]);
 useEffect(()=>{alive.current=true;void refresh();const timer=window.setInterval(()=>{if(!inFlight.current)void refresh();},15000);return()=>{alive.current=false;generation.current++;window.clearInterval(timer);};},[refresh,refreshSignal]);
 const stay=ctx?.stays.find(s=>s.id===stayId);
 const selected=(ctx?.menu??[]).filter(m=>(quantities[m.id]??0)>0);
 const stale=Object.keys(quantities).some(id=>(quantities[id]??0)>0&&!ctx?.menu.some(m=>m.id===id));
 const total=selected.reduce((sum,m)=>sum+m.price*(quantities[m.id]??0),0);
 const orders=ctx?.orders??[];
 useEffect(()=>{const saved=pending&&ctx?.orders.find(o=>o.own_request_id===pending._request_id);if(saved){setCreatedOrderId(saved.id);setPending(null);setQuantities({});setNote('');setStayId('');setView('payment');setNotice('Pesanan sebelumnya telah tersimpan.');onOrderChanged?.();}},[ctx,pending,onOrderChanged]);
 const guestDetail=(id:string)=>guestDetails.find(g=>g.id===id);
 const displayedOrders=dashboardStage?orders.filter(o=>dashboardFnbStage(o,fnbWibDate(now))===dashboardStage):onClose?orders.filter(o=>o.id===createdOrderId||(pending&&o.own_request_id===pending._request_id)):orders;
 const waiting=displayedOrders.filter(o=>o.status==='WAITING_PAYMENT');
 const kitchen=displayedOrders.filter(o=>['RECEIVED','PREPARING','READY'].includes(o.status));
 const history=displayedOrders.filter(o=>['COMPLETE','CANCELLED'].includes(o.status));
 const day=(t:number|string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
 const endTime=(o:Order)=>o.events.filter(e=>e.status===o.status).map(e=>e.occurred_at).sort().slice(-1)[0];
 const todayOrders=displayedOrders.filter(o=>day(o.created_at)===day(now)||(!!endTime(o)&&['COMPLETE','CANCELLED'].includes(o.status)&&day(endTime(o)!)===day(now))).sort((a,b)=>Number(['COMPLETE','CANCELLED'].includes(a.status))-Number(['COMPLETE','CANCELLED'].includes(b.status))||Date.parse(b.created_at)-Date.parse(a.created_at));
 const filteredToday=todayOrders.filter(o=>!filter||stageOf(o.status)===filter);
 const visibleOrders=onClose?displayedOrders:mode==='dashboard'?filteredToday:view==='payment'?waiting:view==='kitchen'?kitchen:view==='all'?displayedOrders.filter(o=>!filter||stageOf(o.status)===filter):history;
 const detailOrder=selectedOrder?orders.find(o=>o.id===selectedOrder):undefined;
 const officialNumber=(o:Order)=>o.status==='WAITING_PAYMENT'||o.status==='CANCELLED'?'Belum bernomor':numbers[o.id]??(numbers[o.id]===null?'ID belum tersedia':'Memuat ID…');
 const firstName=(name:string)=>{const first=name.trim().split(/\s+/)[0];return first?first.charAt(0).toLocaleUpperCase('id-ID')+first.slice(1).toLocaleLowerCase('id-ID'):'—';};
 const orderSource=(o:Order)=>o.room_number==='UMUM'?'Umum':'Kamar '+(o.current_room??o.room_number);
 const methodLabel=(o:Order)=>o.payment_method??guestDetail(o.id)?.method??'—';
 // Numbers are assigned by the server at RECEIVED. Read the existing ticket/receipt snapshots only.
 useEffect(()=>{
  if(!ctx||(mode==='orders'&&!onClose&&view==='new'))return;
  let stopped=false;
  const scope=mode==='dashboard'?todayOrders:mode==='kitchen'?kitchen:visibleOrders;
  const queue=[...scope,...(detailOrder?[detailOrder]:[])].filter((o,i,rows)=>rows.findIndex(r=>r.id===o.id)===i&&o.status!=='WAITING_PAYMENT'&&o.status!=='CANCELLED'&&!numberCache.current[o.id]);
  async function worker(){while(!stopped&&queue.length){const o=queue.shift();if(!o)continue;
   if(Date.now()-(numberAttempts.current.get(o.id)??0)<30000)continue;
   numberAttempts.current.set(o.id,Date.now());
   let number:string|null=null;
   try{const tickets=await fetchServiceTickets(o.id);number=tickets.find(t=>/^BTRDFNB-\d{6,}$/.test(t.transaction_number))?.transaction_number??null;}catch{/* legacy receipt can still supply official number */}
   if(!number&&o.paid_at){try{const receipt=await fnbCall<{transaction_number:string}>('fnb_receipt_data',{_order:o.id});if(/^BTRDFNB-\d{6,}$/.test(receipt.transaction_number))number=receipt.transaction_number;}catch{/* retry on next refresh */}}
   if(alive.current){numberCache.current[o.id]=number;setNumbers(prev=>({...prev,[o.id]:number}));}
  }}
  void Promise.all(Array.from({length:Math.min(4,queue.length)},()=>worker()));
  return()=>{stopped=true;};
 },[ctx,mode,view,filter,selectedOrder,createdOrderId]);
 const completing=completion?orders.find(o=>o.id===completion.id):undefined;
 async function run(action:()=>Promise<void>){
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setNotice('');setError('');
  try{await action();}
  catch(e){setError(message(e));}
  finally{inFlight.current=false;if(alive.current)setBusy(false);}
 }
 function create(){
  if(inFlight.current||!ctx||(!pending&&(!stay||stale||!selected.length||selected.length>50)))return;
  const request:Request=pending??{_request_id:crypto.randomUUID(),_transaction_id:stay!.id,_room_id:stay!.room_id,
   _items:selected.map(m=>({id:m.id,revision:m.revision,quantity:quantities[m.id]??0,price:m.price})).sort((a,b)=>a.id.localeCompare(b.id)),_note:note.trim(),_total:total};
  setPending(request);
  void run(async()=>{
   try{const id=await call<string>('fnb_order_create',request);setCreatedOrderId(id);onOrderChanged?.();}catch(e){
    if (/^(Pesanan tidak valid|Pilih 1–50 jenis menu|Kamar atau status menginap berubah|Menu ganda atau tidak valid|Jumlah\/harga menu tidak valid|Menu atau harga berubah|Total pesanan berubah|Akses ditolak)/.test(message(e))){setPending(null);await refresh();}
    throw e;
   }
   setPending(null);setQuantities({});setNote('');setStayId('');setView('payment');setNotice('Pesanan tersimpan. Konfirmasi pembayaran sebelum masuk antrean dapur.');await refresh();
  });
 }
 function advance(o:Order,status:Status,method:string|null=null,amount:number|null=null){
  void run(async()=>{try{
    await call<string>('fnb_order_advance',{_id:o.id,_revision:o.revision,_next:status,_method:method,_amount:amount});
    setPayment(null);setNotice('Status pesanan diperbarui.');onOrderChanged?.();
    if(serviceReady&&(status==='RECEIVED'||status==='READY')){
     try{setNotice('Status pesanan diperbarui. '+await autoServiceTicket(o.id,status==='RECEIVED'?'KITCHEN':'DELIVERY'));}
     catch(e){setNotice('Status sudah tersimpan. Cetak belum terkonfirmasi. Periksa tiket di antrean, jangan ulangi pembayaran.');setError(message(e));}
    }
   } finally {await refresh();}});
 }
 const switchView=(v:typeof view)=>{setView(v);setPayment(null);setFilter(null);setSelectedOrder(null);};
 function openCompletion(o:Order){setCompletion({id:o.id,revision:o.revision,delivered:false,cashReceived:false});}
 function performNext(o:Order){if(o.status==='READY'){openCompletion(o);return;}if(o.status==='RECEIVED'||o.status==='PREPARING')advance(o,next[o.status]!);}
 const detail=(o:Order)=>{setSelectedOrder(o.id);setPayment(null);};
 const closeDetail=()=>{if(!busy){setSelectedOrder(null);setPayment(null);}};
 const actionLabel=(o:Order)=>o.status==='RECEIVED'?'Mulai Siapkan':o.status==='PREPARING'?'Siap Diantar':o.status==='READY'?'Selesaikan':o.status==='WAITING_PAYMENT'?'Terima / Bayar':'Detail';
 const orderDetail=(o:Order)=><article key={o.id} className="space-y-3 rounded-xl border border-[var(--premium-line)] p-4">
    <header className="flex flex-wrap justify-between gap-2"><div><h4 className="font-semibold">{o.room_number==='UMUM'?'UMUM':'Kamar '+(o.current_room??o.room_number)} · {o.guest_name}</h4><p className="text-xs">{officialNumber(o)} · {time(o.created_at)} WIB</p></div><strong>{progressLabel(o.status)}</strong></header><FnbProgress status={o.status}/>
    {o.room_number!=='UMUM'&&o.current_room!==o.room_number&&<p role="status" className="text-sm font-semibold">{o.current_room?'Kamar pindah dari '+o.room_number+'. Verifikasi lokasi pengantaran.':'Tamu tidak lagi check-in. Koordinasikan dengan petugas.'}</p>}
    <ul className="space-y-1 text-sm">{o.items.map((m,i)=><li key={i} className="flex justify-between gap-2"><span>{m.quantity} × {m.name}</span><span>{money(m.price*m.quantity)}</span></li>)}</ul>
    {o.note&&<p className="text-sm break-words">Catatan: {o.note}</p>}
    {guestDetail(o.id)&&<div className="rounded-lg border border-[var(--premium-line)] p-3 text-sm"><strong>Pesanan QR {o.room_number==='UMUM'?'umum':'kamar'} · {guestDetail(o.id)?.method}</strong>{o.status==='WAITING_PAYMENT'&&<p>Pastikan pesanan dan pembayaran sesuai sebelum diterima dapur.</p>}{guestDetail(o.id)?.method==='QRIS'&&(guestDetail(o.id)?.proof_path?<FnbGuestPhoto bucket="fnb-guest-proofs" path={guestDetail(o.id)?.proof_path??null} alt="Bukti bayar QRIS dari tamu – periksa uang masuk" className="mt-2 max-h-80 max-w-full object-contain"/>:<p>Bukti pembayaran belum diunggah.</p>)}{guestDetail(o.id)?.feedback&&<p>Kritik/saran: {guestDetail(o.id)?.feedback}</p>}</div>}
    <p className="font-semibold">Total {money(o.total)} {o.payment_method&&'· '+o.payment_method}</p>
    {serviceReady&&o.status!=='WAITING_PAYMENT'&&o.status!=='CANCELLED'&&<FnbServiceTickets orderId={o.id} revision={o.revision}/>}
    {o.payment_method==='CASH'&&!o.paid_at&&<p className="text-sm font-semibold">CASH · BELUM LUNAS — tagih {money(o.total)} saat diantar</p>}
    {o.paid_at&&<><p className="text-xs">Dibayar {time(o.paid_at)} WIB</p><FnbReceiptActions orderId={o.id}/></>}
    {o.status==='WAITING_PAYMENT'&&<div className="space-y-2">
     {serviceReady&&o.room_number!=='UMUM'&&guestDetail(o.id)?.method==='CASH'&&<button className={primary} disabled={busy||!o.current_room||o.current_room!==o.room_number} onClick={async()=>{if(await confirm({title:'Terima pesanan CASH?',description:'Pastikan tamu kamar mengonfirmasi pesanan. Pesanan masuk dapur tanpa mencatat pembayaran. Tagih '+money(o.total)+' saat diantar.',confirmLabel:'Terima pesanan',cancelLabel:'Batal'})!==null)advance(o,'RECEIVED','CASH',null);}}>Terima CASH — bayar saat diantar</button>}
     {payment?.id===o.id?<div className="space-y-2 rounded-lg border border-[var(--premium-line)] p-3">
      <p className="text-sm">Pastikan uang diterima oleh Dapur Baturaden. QRIS diperiksa manual, bukan verifikasi otomatis.</p>
      <PremiumSelect aria-label="Metode pembayaran F&B" value={payment.method} disabled={busy} onChange={e=>setPayment({...payment,method:e.target.value,confirmed:false})}><option value="">Pilih metode</option><option value="CASH">CASH</option><option value="QRIS">QRIS</option></PremiumSelect>
      <label className="block text-sm">Nominal diterima (Rp)<input className={field} inputMode="numeric" value={payment.amount} disabled={busy} onChange={e=>setPayment({...payment,amount:e.target.value.replace(/[^0-9]/g,''),confirmed:false})}/></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={payment.confirmed} disabled={busy} onChange={e=>setPayment({...payment,confirmed:e.target.checked})}/>Saya telah memeriksa pembayaran F&B benar-benar diterima.</label>
      <button className={primary} disabled={busy||!payment.confirmed||!payment.method||(!!guestDetail(o.id)&&payment.method!==guestDetail(o.id)?.method)||(guestDetail(o.id)?.method==='QRIS'&&!guestDetail(o.id)?.proof_path)||Number(payment.amount)!==o.total||!o.current_room||o.current_room!==o.room_number} onClick={()=>advance(o,'RECEIVED',payment.method,Number(payment.amount))}>Konfirmasi pembayaran</button>
      <button className={button+' ml-2'} disabled={busy} onClick={()=>setPayment(null)}>Batal</button>
     </div>:<button className={primary} disabled={busy||o.current_room!==o.room_number} onClick={()=>setPayment({id:o.id,method:'',amount:'',confirmed:false})}>Catat pembayaran</button>}
     {!payment&&<button className={button+' ml-2'} disabled={busy} onClick={async()=>{if(await confirm({title:'Batalkan pesanan?',description:'Pesanan belum dibayar akan dibatalkan dan dicatat dalam riwayat.',confirmLabel:'Batalkan pesanan',cancelLabel:'Kembali',danger:true})!==null)advance(o,'CANCELLED');}}>Batalkan pesanan</button>}
    </div>}
    {next[o.status]&&<button className={primary} disabled={busy} onClick={()=>performNext(o)}>{actionLabel(o)}</button>}
    <details className="text-sm"><summary>Riwayat dan petugas</summary><ol className="mt-2 space-y-1">{o.events.map((e,i)=><li key={i}>{labels[e.status]} · {e.actor_name} · {time(e.occurred_at)} WIB</li>)}</ol></details>
   </article>;
 const orderTable=(rows:Order[])=><div className="ta-table-scroll"><table className="ta-table fnb-order-table"><thead><tr>{['ID Pesanan','Nama / Sumber','Progres','Metode Pembayaran','Total','Status'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>
   {rows.map(o=><tr key={o.id}><td><button type="button" className="ta-id fnb-detail-link" aria-label={'Detail pesanan '+officialNumber(o)+' '+o.guest_name} disabled={busy} onClick={()=>detail(o)}>{officialNumber(o)}</button></td><td><b>{firstName(o.guest_name)}</b><div>{orderSource(o)}</div></td><td><FnbProgress status={o.status}/></td><td><span className="fnb-method-label">{methodLabel(o)}</span>{!o.paid_at&&o.status!=='CANCELLED'&&<div className="fnb-payment-unconfirmed">Belum dibayar</div>}</td><td><strong>{money(o.total)}</strong></td><td><span className="fnb-row-status" data-status={o.status}>{o.status==='COMPLETE'?'Selesai':o.status==='CANCELLED'?'Dibatalkan':'Proses'}</span></td></tr>)}
   {!rows.length&&<tr><td colSpan={6}>Belum ada pesanan pada bagian ini.</td></tr>}
   </tbody></table></div>;
 const wrap=(content:ReactNode)=>onClose?<Dialog open onOpenChange={()=>{}}><DialogContent hideCloseButton onInteractOutside={e=>e.preventDefault()} onEscapeKeyDown={e=>e.preventDefault()} className="checkin-reference fnb-dashboard-order w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-1.5rem)] overflow-y-auto gap-0 p-0 rounded-xl border border-gold/30"><div className="ci-header"><DialogDescription className="text-white/85">FOOD &amp; BEVERAGE / DAPUR BATURADEN</DialogDescription><div className="ci-header-title"><DialogTitle asChild><h2>{dashboardStage?'Aktivitas Pesanan':'Form Order'}</h2></DialogTitle><span className="ci-header-id">{dashboardStage?(dashboardStage==='complete'?'Selesai Hari Ini':stageLabels[dashboardStage]):view==='new'?'Order baru':'Rincian pesanan'}</span></div></div><div className="ci-form">{content}<footer className="ci-footer fnb-dashboard-footer"><p className="ci-reminder">{pending?'Selesaikan pemeriksaan pengiriman sebelum menutup.':view==='new'?'Pastikan kamar, menu dan jumlah pesanan sudah sesuai.':'Pembayaran hanya dicatat setelah benar-benar diterima.'}</p><div className="ci-footer-actions"><button type="button" className={button} disabled={busy||!!pending} onClick={onClose}>{view==='new'?'Batal':'Tutup'}</button>{view==='new'&&ctx&&<button type="button" className="fnb-buka fnb-order-submit" disabled={busy||(!pending&&(!stay||stale||!selected.length||selected.length>50))} onClick={create}>{busy?'Menyimpan…':pending?'Ulangi pengiriman':'Simpan pesanan'}</button>}</div></footer></div></DialogContent></Dialog>:content;
 if(!ctx)return wrap(<div className="space-y-3"><p role="status">{error?'Pesanan F&B belum dapat diakses. Backend mungkin belum diaktifkan atau koneksi terputus.':'Memuat pesanan F&B…'}</p>{error&&<p role="alert" className="text-sm">{error}</p>}{error&&<p className="text-xs">Akan mencoba kembali secara otomatis.</p>}</div>);
 return wrap(<div className={'space-y-4 min-w-0'+(onClose?' fnb-order-content':'')}>
  {mode==='dashboard'&&<section className="space-y-3">
   <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Status Pesanan</h3>{onNewOrder&&<div className="flex gap-2"><button className={primary} disabled={busy} onClick={onNewOrder}>+ Order baru</button></div>}</div>
   <div className="fnb-stage-grid">{fnbStages.map(stage=>{const Icon=stageIcons[stage];return <button type="button" key={stage} className="fnb-stage-card" aria-pressed={filter===stage} onClick={()=>{setFilter(filter===stage?null:stage);setSelectedOrder(null);setPayment(null);}}><Icon size={20} aria-hidden="true"/><span>{stageLabels[stage]}</span><strong>{todayOrders.filter(o=>stageOf(o.status)===stage).length}</strong></button>;})}</div>
   <div className="fnb-activity-heading flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">Aktivitas Pesanan</h3><p className="text-xs">{new Date(now).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'full'})}{filter?' · '+stageLabels[filter]:''}</p></div><button type="button" className="fnb-view-all" onClick={()=>onViewAll?.(filter)}>Lihat Semua <ArrowRight size={15} aria-hidden="true"/></button></div>
   {orderTable(filteredToday)}{history.length>=100&&<p className="text-xs">Riwayat yang tersedia dibatasi 100 pesanan selesai/dibatalkan terbaru.</p>}
  </section>}
  {mode==='kitchen'&&<section className="space-y-3"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Antrean dapur</h3></div><div className="grid gap-3 lg:grid-cols-3">{(['RECEIVED','PREPARING','READY'] as const).map(status=><section key={status} className="fnb-kitchen-column"><h4 className="font-semibold">{progressLabel(status)} ({kitchen.filter(o=>o.status===status).length})</h4>{kitchen.filter(o=>o.status===status).map(o=><article key={o.id} className="space-y-2 rounded-lg border border-[var(--premium-line)] bg-[var(--premium-paper)] p-3"><strong>{o.room_number==='UMUM'?'Umum':'Kamar '+(o.current_room??o.room_number)} · {o.guest_name}</strong><p className="text-xs">{officialNumber(o)} · {time(o.created_at)} WIB</p><FnbProgress status={o.status}/>{o.room_number!=='UMUM'&&o.current_room!==o.room_number&&<p className="text-sm font-semibold">Verifikasi lokasi pengantaran dengan receptionist.</p>}<ul className="space-y-1 text-sm">{o.items.map((item,i)=><li key={i}>{item.quantity} × {item.name}</li>)}</ul>{o.note&&<p className="text-sm break-words">Catatan: {o.note}</p>}{status!=='READY'?<button className={primary} disabled={busy} onClick={()=>advance(o,next[status]!)}>{actionLabel(o)}</button>:<p className="text-sm">Penyelesaian melalui Dashboard atau Pesanan.</p>}</article>)}{!kitchen.some(o=>o.status===status)&&<p className="text-sm">Tidak ada pesanan.</p>}</section>)}</div></section>}
  {!onClose&&mode==='orders'&&<div className="flex flex-wrap gap-2" aria-label="Alur pesanan">
   {([['new','Order baru'],['all','Semua Pesanan'],['payment','Menunggu Bayar ('+waiting.length+')'],['kitchen','Antrean Dapur ('+kitchen.length+')'],['history','Riwayat']] as const).map(([v,label])=><button key={v} type="button" aria-pressed={view===v} className={view===v?primary:button} disabled={busy||!!pending} onClick={()=>switchView(v)}>{label}</button>)}
   
  </div>}
  {mode==='orders'&&!onClose&&view==='all'&&<div className="flex flex-wrap gap-2"><button className={filter===null?primary:button} onClick={()=>setFilter(null)}>Semua status</button>{fnbStages.map(stage=><button key={stage} className={filter===stage?primary:button} onClick={()=>setFilter(stage)}>{stageLabels[stage]}</button>)}</div>}
  {error&&<p role="alert" className="rounded-lg border border-red-500/40 p-3 text-sm">{error}</p>}
  {notice&&<p role="status" className="rounded-lg border border-green-600/40 p-3 text-sm">{notice}</p>}
  {mode==='kitchen'?null:mode==='orders'&&view==='new'?<div className={onClose?'ci-grid fnb-order-grid':'grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'}>
   <section className={onClose?"ci-pane fnb-order-pane space-y-3":"space-y-3"}>
    {onClose?<h3><BedDouble aria-hidden="true"/>Identitas Tamu</h3>:<h4 className="font-semibold">Tamu menginap</h4>}
    <PremiumSelect aria-label="Kamar dan tamu menginap" className={field} value={stayId} disabled={busy||!!pending} onChange={e=>setStayId(e.target.value)}>
     <option value="">Pilih kamar</option>{ctx.stays.map(s=><option key={s.id} value={s.id}>{`Kamar ${s.room_number} · ${s.guest_name} · ${s.transaction_number}`}</option>)}
    </PremiumSelect>
    {!ctx.stays.length&&<p className="text-sm">Tidak ada tamu yang sedang check-in.</p>}
    {onClose&&stay&&<dl className="fnb-order-guest"><div><dt>Nama tamu</dt><dd>{stay.guest_name}</dd></div><div><dt>No. kamar</dt><dd>{stay.room_number}</dd></div><div><dt>ID transaksi</dt><dd>{stay.transaction_number}</dd></div></dl>}
    {onClose&&<h3><UtensilsCrossed aria-hidden="true"/>Pilih Menu</h3>}
    <label className={onClose?"fnb-order-label":"block text-sm"}>Cari menu<input className={field} value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <div className={onClose?"fnb-order-menu space-y-2":"max-h-96 space-y-2 overflow-y-auto"}>
    {ctx.menu.filter(m=>(m.name+' '+m.category).toLowerCase().includes(search.toLowerCase())).map(m=><div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--premium-line)] p-3">
      <div className="min-w-0"><strong className="break-words">{m.name}</strong><p className="text-xs">{m.category} · {money(m.price)}</p></div>
      {onClose?<div className="fnb-order-qty" role="group" aria-label={'Jumlah '+m.name}><button type="button" aria-label={'Kurangi '+m.name} disabled={busy||!!pending||!(quantities[m.id]??0)} onClick={()=>setQuantities(q=>({...q,[m.id]:Math.max(0,(q[m.id]??0)-1)}))}><Minus size={15}/></button><output aria-label={'Jumlah '+m.name}>{quantities[m.id]??0}</output><button type="button" aria-label={'Tambah '+m.name} disabled={busy||!!pending||(quantities[m.id]??0)>=99} onClick={()=>setQuantities(q=>({...q,[m.id]:Math.min(99,(q[m.id]??0)+1)}))}><Plus size={15}/></button></div>:<label className="flex items-center gap-2 text-xs">Jumlah<input type="number" min={0} max={99} step={1} aria-label={'Jumlah '+m.name} className={field+' !w-20'} disabled={busy||!!pending} value={quantities[m.id]??0} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=0&&n<=99)setQuantities(q=>({...q,[m.id]:n}));}}/></label>}
     </div>)}
     {!ctx.menu.length&&<p className="text-sm">Belum ada menu tersedia.</p>}
    </div>
   </section>
   <section className={onClose?"ci-pane fnb-order-pane space-y-3":"space-y-3 rounded-xl border border-[var(--premium-line)] p-4"}>
    {onClose?<h3><ClipboardList aria-hidden="true"/>Rincian Pesanan</h3>:<h4 className="font-semibold">Ringkasan pesanan</h4>}
    {onClose&&!selected.length&&<p className="fnb-order-empty">Belum ada menu yang dipilih.</p>}
    {selected.map(m=><div key={m.id} className="flex justify-between gap-2 text-sm"><span>{quantities[m.id]} × {m.name}</span><b>{money(m.price*(quantities[m.id]??0))}</b></div>)}
    {stale&&<p role="alert">Menu berubah atau habis. Kosongkan pilihan dan pilih ulang.</p>}
    <label className={onClose?"fnb-order-label":"block text-sm"}>Catatan pesanan<textarea className={field} maxLength={500} rows={3} value={note} disabled={busy||!!pending} onChange={e=>setNote(e.target.value)}/></label>
    <div className={onClose?"fnb-order-total":"flex justify-between border-t border-[var(--premium-line)] pt-3 font-semibold"}><span>{onClose?"TOTAL PESANAN":"Total"}</span><span>{money(pending?pending._total:total)}</span></div>
    {pending&&<p className="text-sm">Hasil pengiriman belum pasti. Ulangi pengiriman yang sama agar tidak ada pesanan ganda. Jika belum tersimpan, coba lagi dengan ID yang sama.</p>}
    {!onClose&&<button className={primary} disabled={busy||(!pending&&(!stay||stale||!selected.length||selected.length>50))} onClick={create}>{busy?'Menyimpan…':pending?'Ulangi pengiriman':'Simpan pesanan'}</button>}
    {!pending&&<button className={button+' ml-2'} disabled={busy} onClick={()=>{setQuantities({});setNote('');}}>Kosongkan</button>}
    {pending&&<button className={button+' ml-2'} disabled={busy} onClick={()=>{setView('payment');}}>Periksa daftar pesanan</button>}
   </section>
  </div>:<div className="space-y-3">
   {pending&&<div className="space-y-2"><p className="text-sm">Pengiriman sebelumnya belum terkonfirmasi. Jangan membuat pesanan pengganti.</p><button className={button} onClick={()=>setView('new')}>Kembali ke pengiriman</button></div>}
   {onClose?visibleOrders.map(o=>orderDetail(o)):mode==='orders'?orderTable(visibleOrders):null}
   {dashboardStage&&!visibleOrders.length&&<p role="status" className="text-sm">Tidak ada pesanan pada bagian ini.</p>}
   {mode==='orders'&&view==='history'&&<p className="text-xs">Menampilkan hingga 100 pesanan selesai atau dibatalkan terbaru.</p>}
  </div>}
  {!onClose&&selectedOrder&&<Dialog open onOpenChange={()=>{}}><DialogContent hideCloseButton onInteractOutside={e=>e.preventDefault()} onEscapeKeyDown={e=>e.preventDefault()} className={kelasPopupDetail+' fnb-detail-popup p-0 gap-0'}><DialogTitle className="sr-only">Detail Pesanan</DialogTitle><DialogDescription className="sr-only">Rincian pesanan, progres, pembayaran dan riwayat petugas.</DialogDescription><HeaderDetail title="Detail Pesanan" nomor={detailOrder?officialNumber(detailOrder):'Tidak tersedia'} onClose={closeDetail} panorama/><div className="fnb-detail-body">{detailOrder?orderDetail(detailOrder):<p>Pesanan tidak lagi tersedia. Tutup dan tunggu pembaruan daftar otomatis.</p>}{error&&<p role="alert" className="text-sm">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}</div></DialogContent></Dialog>}
  {completion&&<Dialog open onOpenChange={()=>{}}><DialogContent hideCloseButton onInteractOutside={e=>e.preventDefault()} onEscapeKeyDown={e=>e.preventDefault()} className="checkin-reference max-w-md"><DialogTitle>Konfirmasi Penyelesaian Pesanan</DialogTitle><DialogDescription>Pastikan pesanan telah diberikan dan pembayaran diterima.</DialogDescription>{completing&&completing.status==='READY'&&completing.revision===completion.revision?<div className="space-y-3"><div className="flex justify-between"><span>Pesanan {officialNumber(completing)}</span><strong>{money(completing.total)}</strong></div><p>{completing.room_number==='UMUM'?'Umum':'Kamar '+(completing.current_room??completing.room_number)} · {completing.guest_name}</p><label className="flex gap-2"><input type="checkbox" checked={completion.delivered} onChange={e=>setCompletion({...completion,delivered:e.target.checked})}/>Pesanan telah diberikan kepada pelanggan.</label><label className="flex gap-2"><input type="checkbox" checked={!!completing.paid_at||completion.cashReceived} disabled={!!completing.paid_at||completing.payment_method!=='CASH'} onChange={e=>setCompletion({...completion,cashReceived:e.target.checked})}/>{completing.paid_at?'Pembayaran telah tercatat (Lunas).':'Pembayaran CASH telah diterima.'}</label>{!completing.paid_at&&completing.payment_method!=='CASH'&&<p role="alert">Pembayaran belum dapat diverifikasi. Periksa detail pesanan.</p>}<div className="flex justify-end gap-2"><button className={button} onClick={()=>setCompletion(null)}>Batal</button><button className={primary} disabled={busy||!completion.delivered||(!completing.paid_at&&!(completion.cashReceived&&completing.payment_method==='CASH'))} onClick={()=>{setCompletion(null);if(completing.paid_at)advance(completing,'COMPLETE');else advance(completing,'COMPLETE','CASH',completing.total);}}>Selesaikan Pesanan</button></div></div>:<><p role="alert">Pesanan telah berubah. Buka kembali detail untuk memeriksa status terbaru.</p><button className={button} onClick={()=>setCompletion(null)}>Tutup</button></>}</DialogContent></Dialog>}
 </div>);
}
