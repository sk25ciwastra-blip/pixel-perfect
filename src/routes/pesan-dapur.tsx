import {createFileRoute} from '@tanstack/react-router';
import {useCallback,useEffect,useRef,useState} from 'react';
import {UtensilsCrossed,ShoppingBasket,Clock3,ChevronDown,ChevronUp,ArrowRight,Search,ReceiptText} from 'lucide-react';
import {supabase} from '@/integrations/supabase/client';
import {fnbCall,errorMessage,money,validImage,type GuestCatalog,type GuestOrder,type GuestStatus} from '@/lib/fnb-guest';
import {FnbGuestPhoto} from '@/components/fnb-guest-photo';
import {adjustGuestQuantity,MAX_GUEST_QUANTITY} from '@/lib/fnb-guest-cart';
import '@/components/fnb-guest.css';
export const Route=createFileRoute('/pesan-dapur')({
 head:()=>({meta:[{title:'Dapur Baturaden · Pemesanan'},{name:'robots',content:'noindex,nofollow'},{name:'referrer',content:'no-referrer'}]}),
 validateSearch:(s:Record<string,unknown>)=>({room:typeof s['room']==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s['room'])?s['room']:undefined,general:s['general']===1||s['general']==='1'?true:undefined}),
 component:GuestEntry,
});
const statuses:Record<GuestStatus,string>={WAITING_PAYMENT:'Menunggu pembayaran',RECEIVED:'Diterima dapur',PREPARING:'Sedang disiapkan',READY:'Siap diantar',COMPLETE:'Selesai',CANCELLED:'Dibatalkan'};
type Request={_room:string;_guest_name?:string;_code:string;_request_id:string;_items:{id:string;revision:string;quantity:number;price:number}[];_note:string;_total:number;_method:string};
function GuestEntry(){const {room,general}=Route.useSearch();const scope=general?(room?undefined:"general"):room;return <GuestPage key={scope??"none"} room={scope}/>;}
function roomTokenKey(room:string){return 'b25-fnb-room-session:'+room;}
function readRoomToken(room:string){try{return sessionStorage.getItem(roomTokenKey(room))??'';}catch{return '';}}
function keepRoomToken(room:string,token:string){try{sessionStorage.setItem(roomTokenKey(room),token);}catch{/* private browsing still supports this page */}}
function clearRoomToken(room:string){try{sessionStorage.removeItem(roomTokenKey(room));}catch{/* no storage */}}
function newRoomToken(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');}
const expiredSession=(e:unknown)=>/Kode akses tidak valid|Sesi QR berakhir|Sesi menginap berakhir/.test(errorMessage(e));
function GuestPage({room}:{room:string|undefined}){
 const general=room==='general';
 const [guestName,setGuestName]=useState(''),[nameReady,setNameReady]=useState(false);
 const validName=guestName.trim().length>0&&guestName.trim().length<=80&&!/[<>\p{C}\p{Zl}\p{Zp}]/u.test(guestName);
 const [catalog,setCatalog]=useState<GuestCatalog|null>(null);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[code,setCode]=useState(''),[access,setAccess]=useState('');
 const [cart,setCart]=useState<Record<string,number>>({}),[note,setNote]=useState(''),[method,setMethod]=useState(''),[search,setSearch]=useState(''),[category,setCategory]=useState('');
 const [orders,setOrders]=useState<GuestOrder[]>([]),[busy,setBusy]=useState(false),[pending,setPending]=useState<Request|null>(null);
 const [checkoutOpen,setCheckoutOpen]=useState(false),[scrollOrder,setScrollOrder]=useState(false);
 const [feedback,setFeedback]=useState<Record<string,string>>({});const working=useRef(false),checkoutRef=useRef<HTMLElement>(null),ordersRef=useRef<HTMLElement>(null);
 const reload=useCallback(async()=>{if(!room)return;const next=await (general?fnbCall<GuestCatalog>('fnb_general_catalog'):fnbCall<GuestCatalog>('fnb_guest_catalog',{_room:room}));setCatalog(next);},[room,general]);
 const loadOrders=useCallback(async(key:string)=>{
  if(!room)return;const data=await (general?fnbCall<GuestOrder[]>('fnb_general_orders',{_code:key}):fnbCall<GuestOrder[]>('fnb_guest_orders',{_room:room,_code:key}));setOrders(data);return data;
 },[room,general]);
 useEffect(()=>{if(room)void reload().catch(e=>setError(errorMessage(e)));},[room,reload]);
 useEffect(()=>{
  if(!room||!catalog?.room_qr_enabled)return;
  const token=readRoomToken(room);if(!token)return;
  let active=true;
  void (general?fnbCall<GuestOrder[]>('fnb_general_orders',{_code:token}):fnbCall<GuestOrder[]>('fnb_guest_orders',{_room:room,_code:token})).then(data=>{if(active){setOrders(data);setAccess(token);}}).catch(e=>{if(active&&expiredSession(e))clearRoomToken(room);});
  return()=>{active=false;};
 },[room,general,catalog?.room_qr_enabled]);
 useEffect(()=>{
  if(!access)return;
  const timer=window.setInterval(()=>{if(!working.current)void loadOrders(access).catch(e=>{
   if(expiredSession(e)){setError('Sesi pesanan telah berakhir. Hubungi receptionist.');setAccess('');setOrders([]);if(room&&catalog?.room_qr_enabled)clearRoomToken(room);}
  });},15000);
  return()=>window.clearInterval(timer);
 },[access,loadOrders,room,catalog?.room_qr_enabled]);
 useEffect(()=>{if(pending&&orders.some(o=>o.request_id===pending._request_id)){setPending(null);setCart({});setNote('');setMethod('');setCheckoutOpen(false);setNotice('Pesanan tersimpan. Lihat petunjuk pembayaran pada Pesanan saya.');setScrollOrder(true);}},[pending,orders]);
 useEffect(()=>{if(checkoutOpen)checkoutRef.current?.scrollIntoView({behavior:'smooth',block:'start'});},[checkoutOpen]);
 useEffect(()=>{if(scrollOrder&&ordersRef.current){ordersRef.current.scrollIntoView({behavior:'smooth',block:'start'});setScrollOrder(false);}},[scrollOrder,orders]);
 async function run(action:()=>Promise<void>){if(working.current)return;working.current=true;setBusy(true);setError('');setNotice('');try{await action();}catch(e){setError(errorMessage(e));}finally{working.current=false;setBusy(false);}}
 function unlock(){if(!room||!/^[a-f0-9]{12}$/i.test(code))return;const key=code.toUpperCase();void run(async()=>{await loadOrders(key);setAccess(key);setNotice('Akses kamar aktif.');});}
 const chosen=(catalog?.menu??[]).filter(m=>(cart[m.id]??0)>0);
 const total=chosen.reduce((s,m)=>s+m.price*(cart[m.id]??0),0);
 const itemCount=chosen.reduce((s,m)=>s+(cart[m.id]??0),0);
 const quantityLocked=!catalog?.accepting_orders||busy||!!pending;
 const stale=Object.keys(cart).some(id=>(cart[id]??0)>0&&!catalog?.menu.some(m=>m.id===id&&m.status==='AVAILABLE'));
 const categories=[...new Set((catalog?.menu??[]).map(m=>m.category))];
 const visible=(catalog?.menu??[]).filter(m=>(!category||m.category===category)&&(m.name+' '+m.description).toLowerCase().includes(search.trim().toLowerCase()));
 const clearCart=()=>{setCart({});setNote('');setMethod('');setCheckoutOpen(false);};
 function showCheckout(){if(checkoutOpen)checkoutRef.current?.scrollIntoView({behavior:'smooth',block:'start'});else setCheckoutOpen(true);}
 async function ensureAccess(){
  if(access)return access;
  if(!room||!catalog?.room_qr_enabled)throw new Error('Masukkan kode akses kamar.');
  const token=readRoomToken(room)||newRoomToken();
  keepRoomToken(room,token);
  try{await (general?fnbCall<boolean>('fnb_general_open',{_token:token}):fnbCall<boolean>('fnb_guest_open_room',{_room:room,_token:token}));}
  catch(e){if(expiredSession(e))clearRoomToken(room);throw e;}
  setAccess(token);return token;
 }
 function create(){
  if(working.current||!catalog||!room||(general&&!pending&&(!nameReady||!validName))||(!pending&&(!catalog.accepting_orders||!method||(method==='QRIS'&&!catalog.qris_path)||!chosen.length||chosen.length>50||stale||(!catalog.room_qr_enabled&&!access))))return;
  void run(async()=>{
   const request:Request=pending??{_room:room,...(general?{_guest_name:guestName.trim()}:{}),_code:await ensureAccess(),_request_id:crypto.randomUUID(),_items:chosen.map(m=>({id:m.id,revision:m.revision,price:m.price,quantity:cart[m.id]??0})).sort((a,b)=>a.id.localeCompare(b.id)),_note:note.trim(),_total:total,_method:method};
   setPending(request);
   try{if(general){const {_room,...publicRequest}=request;void _room;await fnbCall<string>('fnb_general_create',publicRequest);}else await fnbCall<string>('fnb_guest_create',request);}
   catch(e){if(/^(Pesanan tidak valid|Pilih 1–50|Menu ganda|Jumlah\/harga|Menu atau harga berubah|Total pesanan berubah|Batas pesanan|Pemesanan atau metode|Kode akses|Sesi menginap|Sesi QR|Nama pemesan)/.test(errorMessage(e)))setPending(null);throw e;}
   await loadOrders(request._code);setPending(null);clearCart();setScrollOrder(true);
   setNotice(request._method==='CASH'?(catalog.cash_on_delivery?'Pesanan terkirim. Tunggu penerimaan dapur dan bayar saat diantar.':'Pesanan terkirim. Hubungi petugas untuk pembayaran Cash.'):'Pesanan terkirim. Bayar dan unggah bukti QRIS untuk pemeriksaan petugas.');
  });
 }
 function upload(o:GuestOrder,file:File|undefined){if(!file||!o.proof_path||!access)return;const path=o.proof_path;if(!validImage(file)){setError('Pilih JPG, PNG atau WebP maksimal 2 MB.');return;}void run(async()=>{const {error:uploadError}=await supabase.storage.from('fnb-guest-proofs').upload(path,file,{contentType:file.type,upsert:false});if(uploadError){await loadOrders(access);throw new Error(uploadError.message);}await loadOrders(access);setNotice('Bukti diterima. Petugas akan memeriksa pembayaran secara manual.');});}
 return <main className="fnb-guest-page">
 <header className="fnb-guest-hero"><div className="fnb-guest-brand"><UtensilsCrossed aria-hidden="true"/><div><p>Dapur Baturaden</p><h1>{general?'Pesan di area homestay':'Pesan dari kamar'}</h1></div></div>{catalog&&<span className="fnb-guest-room">{general?'UMUM':'Kamar '+catalog.room_number}</span>}</header>
 {error&&<p className="fnb-guest-error" role="alert">{error}</p>}{notice&&<p role="status" className="fnb-guest-notice">{notice}</p>}
 {!room?<section className="fnb-guest-card"><h2>Scan QR kamar</h2><p>Gunakan QR resmi di kamar atau minta tautan dari receptionist.</p></section>:!catalog?<section className="fnb-guest-card"><p>Menu belum tersedia atau sedang dimuat.</p><button onClick={()=>void run(reload)} disabled={busy}>Muat ulang</button></section>:<>
 <div className="fnb-guest-status"><span className={catalog.accepting_orders?'fnb-guest-open':'fnb-guest-closed'}>{catalog.accepting_orders?'Pemesanan dibuka':'Pemesanan ditutup'}</span>{catalog.eta_minutes&&<span><Clock3 size={15}/> Estimasi {catalog.eta_minutes} menit</span>}{access&&orders.length>0&&<button type="button" onClick={()=>ordersRef.current?.scrollIntoView({behavior:'smooth'})}>Pesanan saya</button>}</div>
 {general&&!nameReady?<section className="fnb-guest-card"><h2>Nama pemesan</h2><p>Khusus pemesanan di area Baturaden 25 Homestay.</p><label>Nama<input value={guestName} maxLength={80} autoComplete="given-name" placeholder="Masukkan nama" onChange={e=>setGuestName(e.target.value)}/></label><button type="button" className="fnb-guest-primary" disabled={!validName} onClick={()=>setNameReady(true)}>Lihat menu <ArrowRight size={18}/></button></section>:<>
 <section className="fnb-guest-card fnb-guest-catalog">
 <div className="fnb-guest-line"><h2>Daftar Menu</h2><button type="button" className="fnb-guest-text-btn" disabled={busy} onClick={()=>void run(reload)}>Muat ulang</button></div>
 <label className="fnb-guest-search"><Search size={18} aria-hidden="true"/><input aria-label="Cari menu" placeholder="Cari makanan atau minuman" value={search} onChange={e=>setSearch(e.target.value)}/></label>
 <nav className="fnb-guest-categories" aria-label="Kategori menu">{['',...categories].map(c=><button type="button" key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c||'Semua'}</button>)}</nav>
 {categories.filter(c=>visible.some(m=>m.category===c)).map(c=><section className="fnb-guest-category" key={c}><h3>{c}</h3><div className="fnb-guest-menu">{visible.filter(m=>m.category===c).map(m=><article key={m.id}><FnbGuestPhoto bucket="fnb-menu-photos" path={m.photo_path} alt={m.name} className="fnb-guest-food"/><div className="fnb-guest-menu-info"><strong>{m.name}</strong>{m.description&&<p>{m.description}</p>}<b>{money(m.price)}</b>{m.status==='SOLD_OUT'?<span className="fnb-guest-sold">Habis</span>:<div className="fnb-guest-quantity" role="group" aria-label={'Jumlah '+m.name}><button type="button" aria-label={'Kurangi '+m.name} disabled={quantityLocked||(cart[m.id]??0)===0} onClick={()=>setCart(c=>adjustGuestQuantity(c,m.id,-1))}><ChevronDown size={22} aria-hidden="true"/></button><output aria-label={'Jumlah '+m.name} aria-live="polite">{cart[m.id]??0}</output><button type="button" aria-label={'Tambah '+m.name} disabled={quantityLocked||(cart[m.id]??0)>=MAX_GUEST_QUANTITY} onClick={()=>setCart(c=>adjustGuestQuantity(c,m.id,1))}><ChevronUp size={22} aria-hidden="true"/></button></div>}</div></article>)}</div></section>)}
 {!visible.length&&<p>{catalog.menu.length?'Menu tidak ditemukan.':'Belum ada menu tersedia.'}</p>}
 </section>
 {(itemCount>0||stale||pending)&&<section ref={checkoutRef} className="fnb-guest-card fnb-guest-checkout"><div className="fnb-guest-line"><h2><ShoppingBasket size={20}/> Rincian Pesanan</h2>{!pending&&<button type="button" className="fnb-guest-text-btn" disabled={busy} onClick={clearCart}>Kosongkan</button>}</div>
 <div className="fnb-guest-summary">{chosen.map(m=><div key={m.id} className="fnb-guest-summary-row"><div><strong>{m.name}</strong><small>{cart[m.id]} × {money(m.price)}</small></div><b>{money(m.price*(cart[m.id]??0))}</b></div>)}</div>
 {stale&&<p role="alert">Menu berubah atau habis. Kosongkan keranjang dan pilih kembali.</p>}
 <div className="fnb-guest-line fnb-guest-total"><div><small>{itemCount} item</small><strong>TOTAL PEMBAYARAN</strong></div><strong>{money(pending?pending._total:total)}</strong></div>
 {!checkoutOpen&&!pending?<button type="button" className="fnb-guest-primary" disabled={busy||stale||!catalog.accepting_orders||!itemCount||chosen.length>50} onClick={showCheckout}>Lanjutkan pemesanan <ArrowRight size={18}/></button>:<>
 {!catalog.room_qr_enabled&&!access&&<div className="fnb-guest-access"><label>Kode akses kamar<input autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} maxLength={12} placeholder="Kode dari receptionist" onChange={e=>setCode(e.target.value.replace(/[^a-f0-9]/gi,'').toUpperCase())}/></label><button type="button" disabled={busy||code.length!==12} onClick={unlock}>Buka akses pesanan</button></div>}
 {general&&<p>Nama pemesan: <strong>{guestName.trim()}</strong></p>}
 <label>Catatan pesanan<textarea rows={3} maxLength={500} placeholder="Contoh: sambal dipisah" value={note} disabled={busy||!!pending} onChange={e=>setNote(e.target.value)}/></label>
 <fieldset disabled={busy||!!pending}><legend>Metode pembayaran</legend><div className="fnb-guest-pay">{['CASH','QRIS'].map(m=><label key={m} data-selected={method===m}><input type="radio" name="method" checked={method===m} disabled={m==='QRIS'&&!catalog.qris_path} onChange={()=>setMethod(m)}/><span><strong>{m}</strong><small>{m==='CASH'?(general?'Bayar pada receptionist':'Bayar saat diantar'):'Bayar dengan QRIS'}</small></span></label>)}</div>{!catalog.qris_path&&<p className="fnb-guest-small">QRIS belum tersedia; gunakan CASH.</p>}</fieldset>
 <p className="fnb-guest-small">{catalog.cash_on_delivery?'QRIS diproses setelah pembayaran diverifikasi. CASH dibayar saat makanan diantar.':'Pesanan diproses setelah pembayaran dikonfirmasi petugas.'}</p>
 {error&&<p className="fnb-guest-error">{error}</p>}
 {pending&&<p>Pengiriman belum terkonfirmasi. Ulangi pengiriman yang sama atau periksa Pesanan saya.</p>}
 <button type="button" className="fnb-guest-primary" disabled={busy||(!pending&&(!chosen.length||chosen.length>50||!method||(method==='QRIS'&&!catalog.qris_path)||stale||!catalog.accepting_orders||(!catalog.room_qr_enabled&&!access)))} onClick={create}>{pending?'Ulangi pengiriman':method==='QRIS'?'Kirim pesanan & lanjut bayar':'Kirim pesanan'}<ArrowRight size={18}/></button>
 {!pending&&<button type="button" onClick={()=>setCheckoutOpen(false)} disabled={busy}>Kembali ke rincian</button>}
 </>}
 </section>}
 {access&&<section ref={ordersRef} className="fnb-guest-card"><div className="fnb-guest-line"><h2><ReceiptText size={20}/> Pesanan saya</h2><button type="button" disabled={busy} onClick={()=>void run(async()=>{await loadOrders(access);})}>Muat ulang</button></div>
 {!orders.length&&<p>Belum ada pesanan.</p>}{orders.map(o=><article className="fnb-guest-order" key={o.id}><div className="fnb-guest-line"><b>{o.transaction_number??('#'+o.id.slice(0,8).toUpperCase())}</b><strong>{catalog.cash_on_delivery&&o.status==='WAITING_PAYMENT'&&o.method==='CASH'?'Menunggu penerimaan dapur':statuses[o.status]}</strong></div>
 {o.items.map((m,i)=><div key={i} className="fnb-guest-line"><span>{m.quantity} × {m.name}</span><span>{money(m.quantity*m.price)}</span></div>)}<p><strong>{money(o.total)} · {o.method}</strong></p>
 {o.status==='WAITING_PAYMENT'&&(o.method==='CASH'?<p>{catalog.cash_on_delivery?'Tunggu penerimaan pesanan. Siapkan uang Cash sesuai nominal untuk dibayar saat makanan diantar.':'Serahkan pembayaran Cash kepada petugas dan tunggu konfirmasi.'}</p>:<><p>Bayar tepat {money(o.total)} ke QRIS resmi Dapur Baturaden. Jangan membayar jika QRIS tidak tampil.</p><FnbGuestPhoto bucket="fnb-guest-assets" path={catalog.qris_path} alt="QRIS resmi Dapur Baturaden" className="fnb-guest-qris"/>{o.proof_received?<p>Bukti terkirim; menunggu pemeriksaan petugas.</p>:o.proof_path&&<label>Unggah bukti pembayaran<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>upload(o,e.target.files?.[0])}/></label>}</>)}
 {o.paid===false&&o.method==='CASH'&&['RECEIVED','PREPARING','READY'].includes(o.status)&&<p>Bayar {money(o.total)} saat makanan diantar.</p>}{o.status==='COMPLETE'&&!o.feedback&&<><label>Kritik dan saran<textarea maxLength={500} value={feedback[o.id]??''} onChange={e=>setFeedback(f=>({...f,[o.id]:e.target.value}))}/></label><button disabled={busy||!(feedback[o.id]??'').trim()} onClick={()=>void run(async()=>{await (general?fnbCall('fnb_general_feedback',{_code:access,_order:o.id,_feedback:feedback[o.id]}):fnbCall('fnb_guest_feedback',{_room:room,_code:access,_order:o.id,_feedback:feedback[o.id]}));await loadOrders(access);setNotice('Terima kasih atas saran Anda.');})}>Kirim saran</button></>}{o.feedback&&<p>Terima kasih atas saran Anda.</p>}
 </article>)}</section>}
 {(itemCount>0||pending)&&<div className="fnb-guest-cartbar"><div><span>{itemCount} item</span><strong>{money(pending?pending._total:total)}</strong></div><button type="button" onClick={showCheckout} disabled={busy||(!pending&&(stale||!catalog.accepting_orders||!itemCount||chosen.length>50))}>{checkoutOpen?'Lihat rincian':'Lanjutkan pemesanan'} <ArrowRight size={18}/></button></div>}
 </>}
 </>}
 </main>;
}
