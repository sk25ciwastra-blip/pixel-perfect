import {createFileRoute} from '@tanstack/react-router';
import {useCallback,useEffect,useRef,useState} from 'react';
import {UtensilsCrossed,ShoppingBasket,Clock3,ChevronDown,ChevronUp} from 'lucide-react';
import {supabase} from '@/integrations/supabase/client';
import {fnbCall,errorMessage,money,validImage,type GuestCatalog,type GuestOrder,type GuestStatus} from '@/lib/fnb-guest';
import {FnbGuestPhoto} from '@/components/fnb-guest-photo';
import {adjustGuestQuantity,MAX_GUEST_QUANTITY} from '@/lib/fnb-guest-cart';
import '@/components/fnb-guest.css';
export const Route=createFileRoute('/pesan-dapur')({
 head:()=>({meta:[{title:'Dapur Baturaden · Pesan dari kamar'},{name:'robots',content:'noindex,nofollow'},{name:'referrer',content:'no-referrer'}]}),
 validateSearch:(s:Record<string,unknown>)=>({room:typeof s['room']==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s['room'])?s['room']:undefined}),
 component:GuestEntry,
});
const statuses:Record<GuestStatus,string>={WAITING_PAYMENT:'Menunggu pembayaran',RECEIVED:'Diterima dapur',PREPARING:'Sedang disiapkan',READY:'Siap diantar',COMPLETE:'Selesai',CANCELLED:'Dibatalkan'};
type Request={_room:string;_code:string;_request_id:string;_items:{id:string;revision:string;quantity:number;price:number}[];_note:string;_total:number;_method:string};
function GuestEntry(){const {room}=Route.useSearch();return <GuestPage key={room??"none"} room={room}/>;}
function GuestPage({room}:{room:string|undefined}){const [catalog,setCatalog]=useState<GuestCatalog|null>(null);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[code,setCode]=useState(''),[access,setAccess]=useState('');
 const [cart,setCart]=useState<Record<string,number>>({}),[note,setNote]=useState(''),[method,setMethod]=useState(''),[search,setSearch]=useState('');
 const [orders,setOrders]=useState<GuestOrder[]>([]),[busy,setBusy]=useState(false),[pending,setPending]=useState<Request|null>(null);
 const [feedback,setFeedback]=useState<Record<string,string>>({});const working=useRef(false);
 const reload=useCallback(async()=>{if(!room)return;const next=await fnbCall<GuestCatalog>('fnb_guest_catalog',{_room:room});setCatalog(next);},[room]);
 const loadOrders=useCallback(async(key:string)=>{
  if(!room)return;const data=await fnbCall<GuestOrder[]>('fnb_guest_orders',{_room:room,_code:key});setOrders(data);return data;
 },[room]);
 useEffect(()=>{setCatalog(null);setAccess('');setCode('');setOrders([]);setCart({});setPending(null);setNote('');setMethod('');setFeedback({});setError('');setNotice('');if(room)void reload().catch(e=>setError(errorMessage(e)));},[room,reload]);
 useEffect(()=>{if(!access)return;const timer=window.setInterval(()=>{if(!working.current)void loadOrders(access).catch(e=>{setError(errorMessage(e));setAccess('');setOrders([]);});},15000);return()=>window.clearInterval(timer);},[access,loadOrders]);
 useEffect(()=>{if(pending&&orders.some(o=>o.request_id===pending._request_id)){setPending(null);setCart({});setNote('');setMethod('');setNotice('Pesanan tersimpan. Ikuti petunjuk metode pembayaran pada riwayat pesanan.');}},[pending,orders]);
 async function run(action:()=>Promise<void>){if(working.current)return;working.current=true;setBusy(true);setError('');setNotice('');try{await action();}catch(e){setError(errorMessage(e));}finally{working.current=false;setBusy(false);}}
 function unlock(){if(!room||!/^[a-f0-9]{12}$/i.test(code))return;const key=code.toUpperCase();void run(async()=>{await loadOrders(key);setAccess(key);setNotice('Akses kamar aktif.');});}
 const chosen=(catalog?.menu??[]).filter(m=>(cart[m.id]??0)>0);
 const total=chosen.reduce((s,m)=>s+m.price*(cart[m.id]??0),0);
 const itemCount=chosen.reduce((s,m)=>s+(cart[m.id]??0),0);
 const quantityLocked=!catalog?.accepting_orders||busy||!!pending;
 const stale=Object.keys(cart).some(id=>(cart[id]??0)>0&&!catalog?.menu.some(m=>m.id===id&&m.status==='AVAILABLE'));
 function create(){if(working.current||!catalog||!room||!access||(!pending&&(!catalog.accepting_orders||!method||!chosen.length||chosen.length>50||stale)))return;
  const request=pending??{_room:room,_code:access,_request_id:crypto.randomUUID(),_items:chosen.map(m=>({id:m.id,revision:m.revision,price:m.price,quantity:cart[m.id]??0})).sort((a,b)=>a.id.localeCompare(b.id)),_note:note.trim(),_total:total,_method:method};setPending(request);
  void run(async()=>{try{await fnbCall<string>('fnb_guest_create',request);}catch(e){if(/^(Pesanan tidak valid|Pilih 1–50|Menu ganda|Jumlah\/harga|Menu atau harga berubah|Total pesanan berubah|Batas pesanan|Pemesanan atau metode|Kode akses|Sesi menginap)/.test(errorMessage(e)))setPending(null);throw e;}await loadOrders(access);setPending(null);setCart({});setNote('');setMethod('');setNotice(request._method==='CASH'?(catalog?.cash_on_delivery?'Pesanan terkirim. Tunggu penerimaan dapur dan bayar saat diantar.':'Pesanan terkirim. Hubungi petugas untuk pembayaran Cash.'):'Pesanan terkirim. Bayar dan unggah bukti QRIS untuk pemeriksaan petugas.');});
 }
 function upload(o:GuestOrder,file:File|undefined){if(!file||!o.proof_path||!access)return;const path=o.proof_path;if(!validImage(file)){setError('Pilih JPG, PNG atau WebP maksimal 2 MB.');return;}void run(async()=>{const {error:uploadError}=await supabase.storage.from('fnb-guest-proofs').upload(path,file,{contentType:file.type,upsert:false});if(uploadError){await loadOrders(access);throw new Error(uploadError.message);}await loadOrders(access);setNotice('Bukti diterima. Petugas akan memeriksa pembayaran secara manual.');});}
 return <main className="fnb-guest-page">
 <header className="fnb-guest-hero"><UtensilsCrossed aria-hidden="true"/><div><p>Dapur Baturaden</p><h1>Pesan dari kamar</h1>{catalog&&<span>Kamar {catalog.room_number}</span>}</div></header>
 {error&&<p className="fnb-guest-error" role="alert">{error}</p>}{notice&&<p role="status" className="fnb-guest-notice">{notice}</p>}
 {!room?<section className="fnb-guest-card"><h2>Scan QR kamar</h2><p>Gunakan QR resmi di kamar atau minta tautan dari receptionist.</p></section>:!catalog?<section className="fnb-guest-card"><p>Menu belum tersedia atau sedang dimuat.</p><button onClick={()=>void run(reload)} disabled={busy}>Muat ulang</button></section>:<>
 <section className="fnb-guest-card"><div className="fnb-guest-line"><strong>{catalog.accepting_orders?'Pemesanan dibuka':'Pemesanan mandiri ditutup'}</strong>{catalog.eta_minutes&&<span><Clock3 size={14}/> Estimasi {catalog.eta_minutes} menit</span>}</div>
 {!access?<><label>Kode akses kamar<input autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} maxLength={12} placeholder="Kode dari receptionist" onChange={e=>setCode(e.target.value.replace(/[^a-f0-9]/gi,'').toUpperCase())}/></label><button className="fnb-guest-primary" disabled={busy||code.length!==12} onClick={unlock}>Buka akses pesanan</button><p className="fnb-guest-small">Pilih menu terlebih dahulu. Masukkan kode dari receptionist sebelum mengirim pesanan.</p></>:<div className="fnb-guest-line"><span>Akses kamar aktif</span><button disabled={busy||!!pending} onClick={()=>{setAccess('');setCode('');setOrders([]);setFeedback({});setCart({});setMethod('');setNote('');}}>Keluar akses</button></div>}
 </section>
 <section className="fnb-guest-card"><div className="fnb-guest-line"><h2>Daftar menu</h2><button disabled={busy} onClick={()=>void run(reload)}>Muat ulang</button></div><label>Cari menu<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
 {([...new Set(catalog.menu.map(m=>m.category))]).map(category=><section key={category}><h3>{category}</h3><div className="fnb-guest-menu">{catalog.menu.filter(m=>m.category===category&&(m.name+' '+m.description).toLowerCase().includes(search.toLowerCase())).map(m=><article key={m.id}><FnbGuestPhoto bucket="fnb-menu-photos" path={m.photo_path} alt={m.name} className="fnb-guest-food"/><strong>{m.name}</strong>{m.description&&<p>{m.description}</p>}<b>{money(m.price)}</b>{m.status==='SOLD_OUT'?<span className="fnb-guest-sold">Habis</span>:<div className="fnb-guest-quantity" role="group" aria-label={'Jumlah '+m.name}><button type="button" aria-label={'Kurangi '+m.name} disabled={quantityLocked||(cart[m.id]??0)===0} onClick={()=>setCart(c=>adjustGuestQuantity(c,m.id,-1))}><ChevronDown size={22} aria-hidden="true"/></button><output aria-label={'Jumlah '+m.name} aria-live="polite">{cart[m.id]??0}</output><button type="button" aria-label={'Tambah '+m.name} disabled={quantityLocked||(cart[m.id]??0)>=MAX_GUEST_QUANTITY} onClick={()=>setCart(c=>adjustGuestQuantity(c,m.id,1))}><ChevronUp size={22} aria-hidden="true"/></button></div>}</article>)}</div></section>)}
 {!catalog.menu.length&&<p>Belum ada menu tersedia.</p>}
 </section>
 {!access&&(itemCount>0||stale)&&<section className="fnb-guest-card"><h2><ShoppingBasket size={20}/> Keranjang</h2>{chosen.map(m=><div key={m.id} className="fnb-guest-line"><span>{cart[m.id]} × {m.name}</span><b>{money(m.price*(cart[m.id]??0))}</b></div>)}<div className="fnb-guest-line fnb-guest-total"><strong>{itemCount} item</strong><strong>{money(total)}</strong></div>{stale&&<p role="alert">Menu berubah atau habis. Kosongkan keranjang dan pilih kembali.</p>}<p>Masukkan kode akses kamar di atas untuk mengirim pesanan.</p><button type="button" disabled={busy||!!pending} onClick={()=>setCart({})}>Kosongkan keranjang</button></section>}
 {access&&<section className="fnb-guest-card"><h2><ShoppingBasket size={20}/> Pesanan baru</h2>{chosen.map(m=><div key={m.id} className="fnb-guest-line"><span>{cart[m.id]} × {m.name}</span><b>{money(m.price*(cart[m.id]??0))}</b></div>)}{stale&&<p role="alert">Menu berubah atau habis. Kosongkan keranjang dan pilih kembali.</p>}
 <label>Catatan pesanan<textarea rows={3} maxLength={500} value={note} disabled={busy||!!pending} onChange={e=>setNote(e.target.value)}/></label>
 <fieldset disabled={busy||!!pending}><legend>Pembayaran</legend><div className="fnb-guest-pay">{['CASH','QRIS'].map(m=><label key={m}><input type="radio" name="method" checked={method===m} disabled={m==='QRIS'&&!catalog.qris_path} onChange={()=>setMethod(m)}/>{m}</label>)}</div>{!catalog.qris_path&&<p className="fnb-guest-small">QRIS belum tersedia; gunakan Cash.</p>}</fieldset>
 <div className="fnb-guest-line fnb-guest-total"><strong>Total</strong><strong>{money(pending?pending._total:total)}</strong></div><p>{catalog.cash_on_delivery?'QRIS diproses setelah pembayaran diverifikasi. CASH dapat dibayar saat makanan diantar.':'Pesanan diproses setelah pembayaran dikonfirmasi petugas.'}</p>
 {pending&&<p>Pengiriman belum terkonfirmasi. Ulangi pengiriman yang sama atau periksa daftar pesanan.</p>}
 <button className="fnb-guest-primary" disabled={busy||(!pending&&(!chosen.length||chosen.length>50||!method||stale||!catalog.accepting_orders))} onClick={create}>{pending?'Ulangi pengiriman':'Kirim pesanan'}</button>
 {!pending&&<button disabled={busy} onClick={()=>{setCart({});setNote('');}}>Kosongkan keranjang</button>}
 </section>}
 {access&&<section className="fnb-guest-card"><div className="fnb-guest-line"><h2>Pesanan saya</h2><button disabled={busy} onClick={()=>void run(async()=>{await loadOrders(access);})}>Muat ulang</button></div>
 {!orders.length&&<p>Belum ada pesanan.</p>}{orders.map(o=><article className="fnb-guest-order" key={o.id}><div className="fnb-guest-line"><b>{o.transaction_number??('#'+o.id.slice(0,8).toUpperCase())}</b><strong>{catalog.cash_on_delivery&&o.status==='WAITING_PAYMENT'&&o.method==='CASH'?'Menunggu penerimaan dapur':statuses[o.status]}</strong></div>
 {o.items.map((m,i)=><div key={i} className="fnb-guest-line"><span>{m.quantity} × {m.name}</span><span>{money(m.quantity*m.price)}</span></div>)}<p><strong>{money(o.total)} · {o.method}</strong></p>
 {o.status==='WAITING_PAYMENT'&&(o.method==='CASH'?<p>{catalog.cash_on_delivery?'Tunggu penerimaan pesanan. Siapkan uang Cash sesuai nominal untuk dibayar saat makanan diantar.':'Serahkan pembayaran Cash kepada petugas dan tunggu konfirmasi.'}</p>:<><p>Bayar tepat {money(o.total)} ke QRIS resmi Dapur Baturaden. Jangan membayar jika QRIS tidak tampil.</p><FnbGuestPhoto bucket="fnb-guest-assets" path={catalog.qris_path} alt="QRIS resmi Dapur Baturaden" className="fnb-guest-qris"/>{o.proof_received?<p>Bukti terkirim; menunggu pemeriksaan petugas.</p>:o.proof_path&&<label>Unggah bukti pembayaran<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>upload(o,e.target.files?.[0])}/></label>}</>)}
 {o.paid===false&&o.method==='CASH'&&['RECEIVED','PREPARING','READY'].includes(o.status)&&<p>Bayar {money(o.total)} saat makanan diantar.</p>}{o.status==='COMPLETE'&&!o.feedback&&<><label>Kritik dan saran<textarea maxLength={500} value={feedback[o.id]??''} onChange={e=>setFeedback(f=>({...f,[o.id]:e.target.value}))}/></label><button disabled={busy||!(feedback[o.id]??'').trim()} onClick={()=>void run(async()=>{await fnbCall('fnb_guest_feedback',{_room:room,_code:access,_order:o.id,_feedback:feedback[o.id]});await loadOrders(access);setNotice('Terima kasih atas saran Anda.');})}>Kirim saran</button></>}{o.feedback&&<p>Terima kasih atas saran Anda.</p>}
 </article>)}</section>}
 </>}
 </main>;
}
