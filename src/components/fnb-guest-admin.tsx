import {useCallback,useEffect,useRef,useState} from 'react';
import {PremiumSelect} from '@/components/premium-select';
import {usePremiumConfirmation} from '@/components/premium-confirmation';
import {supabase} from '@/integrations/supabase/client';
import {fnbCall,errorMessage,validImage,type GuestStaffContext} from '@/lib/fnb-guest';
import {permanentRoomQrLink,permanentGeneralQrLink,roomQrSvg} from '@/lib/fnb-room-qr';
import {QrCode} from 'lucide-react';
import {FnbGuestPhoto} from '@/components/fnb-guest-photo';
const field='w-full min-w-0 rounded-md border border-[var(--premium-line)] bg-[var(--premium-surface)] px-3 py-2 text-sm';
const button='rounded-lg border border-[var(--premium-line)] bg-[var(--premium-surface)] px-3 py-2 text-sm font-semibold disabled:opacity-50';
export function FnbGuestAdmin({owner}:{owner:boolean}){
 const confirm=usePremiumConfirmation();const [ctx,setCtx]=useState<GuestStaffContext|null>(null),[room,setRoom]=useState(''),[qrRoom,setQrRoom]=useState(''),[stay,setStay]=useState('');
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [issued,setIssued]=useState<{code:string;expires_at:string;room_id:string}|null>(null);
 const [open,setOpen]=useState(false),[eta,setEta]=useState(''),[qris,setQris]=useState<string|null>(null);
 const inFlight=useRef(false),refreshing=useRef(false),initialized=useRef(false),alive=useRef(true),generation=useRef(0);
 const [readError,setReadError]=useState('');
 const refresh=useCallback(async()=>{const seq=++generation.current;const data=await fnbCall<GuestStaffContext>('fnb_guest_staff_context');if(alive.current&&seq===generation.current){setCtx(data);setReadError('');if(!initialized.current){initialized.current=true;setOpen(data.settings.accepting_orders);setEta(data.settings.eta_minutes?.toString()??'');setQris(data.settings.qris_path);}}return data;},[]);
 useEffect(()=>{alive.current=true;const poll=async()=>{if(inFlight.current||refreshing.current)return;refreshing.current=true;const seq=generation.current+1;try{await refresh();}catch(e){if(alive.current&&seq===generation.current){setCtx(null);setReadError(errorMessage(e));}}finally{refreshing.current=false;}};void poll();const timer=window.setInterval(()=>void poll(),15000);return()=>{alive.current=false;generation.current++;refreshing.current=false;window.clearInterval(timer);};},[refresh]);
 async function run(action:()=>Promise<void>){if(inFlight.current)return;inFlight.current=true;generation.current++;setBusy(true);setError('');setNotice('');try{await action();}catch(e){setError(errorMessage(e));}finally{inFlight.current=false;setBusy(false);}}
 const selected=ctx?.rooms.find(r=>r.id===room);
 const isGeneral=room==='general'&&ctx?.general_qr_enabled===true;
 const qrLabel=isGeneral?'UMUM':selected?'Kamar '+selected.room_number:'';
 const link=isGeneral&&qrRoom==='general'?permanentGeneralQrLink():selected&&qrRoom===selected.id?permanentRoomQrLink(selected.id):'';
 let qr='';if(link){try{qr='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(roomQrSvg(link));}catch{/* link still works */}}
 function issue(revoke:boolean){if(!stay)return;void run(async()=>{const picked=ctx?.stays.find(s=>s.id===stay);if(!picked)throw new Error('Pilih tamu aktif.');const result=await confirm({title:revoke?'Cabut akses pesanan?':'Buat kode akses baru?',description:'Kode sebelumnya untuk sesi ini akan dinonaktifkan. Berikan kode baru hanya kepada tamu yang sedang menginap.',confirmLabel:revoke?'Cabut akses':'Buat kode',cancelLabel:'Batal'});if(result===null)return;setIssued(null);
 const d=await fnbCall<{code:string;expires_at:string;room_id:string}>('fnb_guest_issue_access',{_transaction:stay,_revoke:revoke});if(!revoke){setIssued(d);setRoom(d.room_id);setQrRoom(d.room_id);}setNotice(revoke?'Akses dicabut.':'Kode akses baru dibuat.');await refresh();});}
 function save(){if(!owner)return;void run(async()=>{await fnbCall('fnb_guest_save_settings',{_open:open,_eta:eta?Number(eta):null,_qris_path:qris});await refresh();setNotice('Pengaturan pemesanan mandiri tersimpan.');});}
 function upload(file:File|undefined){if(!owner||!file)return;if(!validImage(file)){setError('Pilih JPG, PNG atau WebP maksimal 2 MB.');return;}void run(async()=>{const ext=file.type==='image/png'?'png':file.type==='image/jpeg'?'jpg':'webp';const path=crypto.randomUUID()+'.'+ext;const {error}=await supabase.storage.from('fnb-guest-assets').upload(path,file,{contentType:file.type,upsert:false});if(error)throw new Error(error.message);setQris(path);setNotice('Gambar QRIS diunggah. Periksa lalu simpan pengaturan agar dipakai tamu.');});}
 return <section className="space-y-4"><p>{ctx?.room_qr_enabled?'QR permanen kamar untuk melihat menu dan memesan tanpa kode manual. Pesanan hanya tersedia untuk sesi check-in aktif.':'QR kamar permanen untuk melihat menu. Kode akses terpisah berlaku 24 jam atau sampai check-out/pindah kamar.'}</p>
 {error&&<p role="alert" className="rounded-lg border border-red-500/40 p-3 text-sm">{error}</p>}{notice&&<p role="status" className="rounded-lg border border-green-500/40 p-3 text-sm">{notice}</p>}
 {!ctx?<><p>Backend QR kamar belum tersedia atau sedang dimuat.</p>{readError&&<p role="alert" className="text-sm">{readError} · Akan mencoba kembali secara otomatis.</p>}</>:<>
 <div className="grid gap-4 lg:grid-cols-2">
 <div className="space-y-3 rounded-xl border border-[var(--premium-line)] p-4"><h4 className="font-semibold">QR permanen kamar / umum</h4><div className="flex items-center gap-2"><div className="min-w-0 flex-1"><PremiumSelect aria-label="Pilih kamar QR" value={room} onChange={e=>{setRoom(e.target.value);setQrRoom('');}}><option value="">Pilih kamar / umum</option>{ctx.general_qr_enabled&&<option value="general">Umum</option>}{ctx.rooms.map(r=><option key={r.id} value={r.id}>{'Kamar '+r.room_number}</option>)}</PremiumSelect></div><button type="button" className={button+' inline-flex shrink-0 items-center gap-2'} disabled={busy||(!selected&&!isGeneral)} onClick={()=>setQrRoom(room)}><QrCode size={16} aria-hidden="true"/>QR</button></div>
 {link&&<><p className="font-semibold">{qrLabel}</p>{qr?<img className="mx-auto w-56 max-w-full border bg-white" src={qr} alt={'QR permanen pemesanan '+qrLabel}/>:<p>QR belum dapat dibuat. Gunakan tautan.</p>}<p className="break-all text-xs">{link}</p><div className="flex flex-wrap gap-2">{qr&&<a className={button} href={qr} download={isGeneral?'QR-Dapur-Umum.svg':'QR-Dapur-Kamar-'+selected?.room_number+'.svg'}>Unduh QR</a>}<button className={button} onClick={()=>void run(async()=>{await navigator.clipboard.writeText(link);setNotice('Tautan pemesanan disalin.');})}>Salin tautan</button></div></>}
 </div>
 {!ctx.room_qr_enabled&&<div className="space-y-3 rounded-xl border border-[var(--premium-line)] p-4"><h4 className="font-semibold">Kode akses sesi menginap</h4><PremiumSelect aria-label="Pilih tamu aktif untuk kode" value={stay} disabled={busy} onChange={e=>{setStay(e.target.value);setIssued(null);}}><option value="">Pilih tamu aktif</option>{ctx.stays.map(s=><option key={s.id} value={s.id}>{'Kamar '+s.room_number+' · '+s.guest_name}</option>)}</PremiumSelect>
 {ctx.stays.find(s=>s.id===stay)?.access_expires&&<p className="text-sm">Kode aktif sampai {new Date(ctx.stays.find(s=>s.id===stay)!.access_expires!).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB.</p>}
 <button className={button} disabled={busy||!stay} onClick={()=>issue(false)}>Buat / ganti kode</button><button className={button+' ml-2'} disabled={busy||!stay} onClick={()=>issue(true)}>Cabut akses</button>
 {issued&&<div className="rounded-lg border border-[var(--premium-line)] p-3"><p>Berikan hanya kepada tamu ini:</p><strong className="font-mono text-2xl tracking-widest">{issued.code}</strong><p className="text-xs">Kode terlihat sekali. Berlaku sampai {new Date(issued.expires_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB atau sesi berakhir.</p></div>}
 
 </div>}</div>
 {owner&&<div className="space-y-3 rounded-xl border border-[var(--premium-line)] p-4"><h4 className="font-semibold">Pengaturan pemesanan mandiri</h4>
 <label className="flex items-center gap-2"><input type="checkbox" checked={open} disabled={busy} onChange={e=>setOpen(e.target.checked)}/> Terima pesanan mandiri</label>
 <label className="block text-sm">Estimasi penyajian (menit, opsional)<input type="number" min={1} max={240} step={1} value={eta} disabled={busy} className={field} onChange={e=>setEta(e.target.value)}/></label>
 <p className="text-sm">Unggah gambar QRIS asli milik Dapur Baturaden. Pastikan barcode dapat dipindai dan rekening benar; jangan gunakan QRIS Homestay.</p><FnbGuestPhoto bucket="fnb-guest-assets" path={qris} alt="Pratinjau QRIS Dapur Baturaden" className="w-48 max-w-full"/>
 <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>upload(e.target.files?.[0])}/>{qris&&<button className={button} disabled={busy} onClick={()=>setQris(null)}>Nonaktifkan QRIS</button>}
 <button className="fnb-buka" disabled={busy||(eta!==''&&(!Number.isInteger(Number(eta))||Number(eta)<1||Number(eta)>240))} onClick={save}>Simpan pengaturan</button></div>}
 </>}
 </section>;
}
