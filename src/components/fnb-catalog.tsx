import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ImageOff, RefreshCw, Plus, Pencil, UtensilsCrossed } from 'lucide-react';
import { rpc } from '@/lib/data-live';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { PremiumSelect } from '@/components/premium-select';

type Status = 'AVAILABLE' | 'SOLD_OUT' | 'INACTIVE';
type Category = {id:string; name:string; revision:string};
type Item = {id:string; category_id:string; name:string; description:string; price:number; status:Status; photo_path:string|null; revision:string};
type Catalog = {categories:Category[]; items:Item[]; can_manage:boolean; can_stock:boolean};
type Draft = {id:string|null; revision:string|null; category_id:string; name:string; description:string; price:string; status:Status; photo_path:string|null};
const bucket = 'fnb-menu-photos';
const statuses: Record<Status,string> = {AVAILABLE:'Tersedia', SOLD_OUT:'Habis', INACTIVE:'Nonaktif'};
const money = (v:number) => new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(v);
const field = 'w-full rounded-md border border-[var(--premium-line)] bg-[var(--premium-surface)] px-3 py-2 text-sm text-[var(--premium-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold-krem)]';
const blank = (category_id:string):Draft => ({id:null,revision:null,category_id,name:'',description:'',price:'',status:'AVAILABLE',photo_path:null});
function errorMessage(e:unknown){return e instanceof Error?e.message:'Tindakan belum dapat diselesaikan.';}
async function request(name:string, args?:Record<string,unknown>){
 const {data,error}=await rpc(name,args);
 if(error)throw new Error(error.message);
 return data;
}

function MenuImage({path,name}:{path:string|null;name:string}){
 const [url,setUrl]=useState<string|null>(null);
 useEffect(()=>{
   let alive=true;
   setUrl(null);
   if(!path)return;
   const refresh=async()=>{
     try{
       const {data,error}=await supabase.storage.from(bucket).createSignedUrl(path,600);
       if(alive)setUrl(error?null:data?.signedUrl??null);
     }catch{if(alive)setUrl(null);}
   };
   void refresh();
   const timer=window.setInterval(()=>void refresh(),540000);
   return ()=>{alive=false;window.clearInterval(timer);};
 },[path]);
 return <div className="aspect-[16/10] overflow-hidden rounded-t-lg bg-[var(--premium-highlight)]">
   {url?<img src={url} alt={name} loading="lazy" onError={()=>setUrl(null)} className="h-full w-full object-cover"/>:
    <div className="flex h-full flex-col items-center justify-center gap-1 text-[var(--premium-muted)]"><ImageOff className="size-6"/><span className="text-xs">Foto belum tersedia</span></div>}
 </div>;
}

export function FnbCatalog({owner,stock}:{owner:boolean;stock:boolean}){
 const [catalog,setCatalog]=useState<Catalog|null>(null);
 const [loading,setLoading]=useState(true);
 const [readError,setReadError]=useState('');
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [search,setSearch]=useState('');
 const [category,setCategory]=useState('');
 const [filter,setFilter]=useState<Status|''>('');
 const [preview,setPreview]=useState(false);
 const [draft,setDraft]=useState<Draft|null>(null);
 const [catDraft,setCatDraft]=useState<{id:string|null;revision:string|null;name:string}|null>(null);
 const [file,setFile]=useState<File|null>(null);
 const [busy,setBusy]=useState(false);
 const pending=useRef(false);
 const generation=useRef(0);
 const reload=useCallback(async()=>{
   const current=++generation.current;
   try{
     const result=await request('fnb_catalog_list');
     if(!result||!Array.isArray(result.categories)||!Array.isArray(result.items))throw new Error('Akses katalog belum tersedia.');
     if(current===generation.current){setCatalog(result as Catalog);setReadError('');}
   }catch{
     if(current===generation.current){setCatalog(null);setReadError('Katalog belum dapat dimuat. Backend katalog mungkin belum aktif atau sesi akses telah berubah.');}
   }finally{if(current===generation.current)setLoading(false);}
 },[]);
 useEffect(()=>{
   void reload();
   const refresh=()=>{if(!pending.current)void reload();};
   window.addEventListener('focus',refresh);
   const timer=window.setInterval(refresh,30000);
   return ()=>{generation.current++;window.removeEventListener('focus',refresh);window.clearInterval(timer);};
 },[reload]);
 const canManage=owner&&catalog?.can_manage===true;
 const canStock=stock&&catalog?.can_stock===true;
 async function mutate(action:()=>Promise<void>,message:string){
   if(pending.current||!catalog)return;
   pending.current=true;setBusy(true);setError('');setNotice('');
   try{await action();setNotice(message);await reload();}
   catch(e){setError(errorMessage(e));}
   finally{pending.current=false;setBusy(false);}
 }
 function beginItem(item?:Item){
   if(!canManage||busy)return;
   setCatDraft(null);setFile(null);setError('');
   setDraft(item?{...item,price:String(item.price)}:blank(catalog?.categories[0]?.id??''));
 }
 async function saveItem(event:FormEvent){
   event.preventDefault();
   if(!canManage||!draft)return;
   const d={...draft};
   if(!d.category_id||!d.name.trim()||!/^\d+$/.test(d.price)||Number(d.price)<1||Number(d.price)>100000000){
     setError('Pilih kategori, isi nama, dan masukkan harga rupiah bulat yang valid.');return;
   }
   if(file&&(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2097152||file.size===0)){
     setError('Foto harus berupa JPG, PNG atau WebP, maksimal 2 MB.');return;
   }
   await mutate(async()=>{
     if(file){
       const ext=file.type==='image/jpeg'?'jpg':file.type==='image/png'?'png':'webp';
       const path=crypto.randomUUID()+'.'+ext;
       const {error:uploadError}=await supabase.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false});
       if(uploadError)throw new Error('Foto belum berhasil diunggah. Coba lagi.');
       d.photo_path=path;
       setDraft(d);setFile(null);
     }
     await request('fnb_save_item',{_id:d.id,_revision:d.revision,_category_id:d.category_id,_name:d.name.trim(),_description:d.description.trim(),_price:Number(d.price),_status:d.status,_photo_path:d.photo_path});
     setDraft(null);setFile(null);
   },'Menu berhasil disimpan.');
 }
 async function saveCategory(event:FormEvent){
   event.preventDefault();if(!canManage||!catDraft||!catDraft.name.trim())return;
   const d=catDraft;
   await mutate(async()=>{await request('fnb_save_category',{_id:d.id,_revision:d.revision,_name:d.name.trim()});setCatDraft(null);},'Kategori berhasil disimpan.');
 }
 function setStatus(item:Item){
   if(!canStock||item.status==='INACTIVE')return;
   void mutate(async()=>{await request('fnb_set_availability',{_id:item.id,_revision:item.revision,_status:item.status==='AVAILABLE'?'SOLD_OUT':'AVAILABLE'});},'Ketersediaan berhasil diperbarui.');
 }
 if(loading)return <p role="status" className="mt-3 text-sm">Memuat katalog...</p>;
 if(!catalog)return <div className="mt-3 space-y-3"><p role="alert" className="text-sm">{readError}</p><Button type="button" variant="outline" onClick={()=>void reload()}><RefreshCw className="size-4"/> Muat Ulang</Button></div>;
 const categoryName=(id:string)=>catalog.categories.find(c=>c.id===id)?.name??'Kategori';
 const visible=catalog.items.filter(i=>(!preview||i.status!=='INACTIVE')&&(!category||i.category_id===category)&&(!filter||i.status===filter)&&(!search||[i.name,i.description,categoryName(i.category_id)].join(' ').toLowerCase().includes(search.trim().toLowerCase())));
 return <div className="fnb-catalog mt-4 space-y-4">
   <div className="flex flex-wrap items-center justify-between gap-2">
     <p className="text-sm text-[var(--premium-muted)]">{catalog.items.length} menu · {catalog.categories.length} kategori</p>
     <div className="flex flex-wrap gap-2">
       <Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>{setFilter('');setPreview(v=>!v);setDraft(null);setCatDraft(null);setFile(null);}}>{preview?'Kembali ke Daftar':'Pratinjau Katalog'}</Button>
       <Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void reload()}><RefreshCw className="size-4"/> Muat Ulang</Button>
       {canManage&&!preview&&<Button type="button" size="sm" disabled={busy||!catalog.categories.length} onClick={()=>beginItem()}><Plus className="size-4"/> Tambah Menu</Button>}
     </div>
   </div>
   {error&&<p role="alert" className="rounded-md bg-[color-mix(in_oklab,var(--premium-danger)_10%,var(--premium-paper))] p-3 text-sm text-[var(--premium-danger)]">{error}</p>}
   {notice&&<p role="status" className="rounded-md bg-[color-mix(in_oklab,var(--premium-success)_10%,var(--premium-paper))] p-3 text-sm text-[var(--premium-success)]">{notice}</p>}
   {canManage&&!preview&&<div className="rounded-lg border border-[var(--premium-line)] p-3">
     <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">Kategori</h4><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>{setDraft(null);setFile(null);setCatDraft({id:null,revision:null,name:''});}}><Plus className="size-4"/> Tambah Kategori</Button></div>
     <div className="mt-2 flex flex-wrap gap-2">{catalog.categories.map(c=><button key={c.id} disabled={busy} type="button" onClick={()=>{setDraft(null);setFile(null);setCatDraft(c);}} className="flex items-center gap-2 rounded-md border border-[var(--premium-line)] px-3 py-1.5 text-sm">{c.name} <Pencil className="size-3"/></button>)}</div>
     {!catalog.categories.length&&<p className="mt-2 text-sm text-[var(--premium-muted)]">Buat kategori dahulu sebelum menambah menu.</p>}
     {catDraft&&<form onSubmit={saveCategory} className="mt-3 flex flex-wrap items-end gap-2"><label className="min-w-40 flex-1 text-sm font-medium">Nama Kategori<input className={field} value={catDraft.name} maxLength={80} required disabled={busy} onChange={e=>setCatDraft({...catDraft,name:e.target.value})}/></label><Button type="button" variant="outline" disabled={busy} onClick={()=>setCatDraft(null)}>Batal</Button><Button type="submit" disabled={busy}>{busy?'Menyimpan…':'Simpan'}</Button></form>}
   </div>}
   {draft&&canManage&&!preview&&<form onSubmit={saveItem} className="space-y-3 rounded-lg border border-[var(--premium-line)] bg-[var(--premium-surface)] p-4">
     <h4 className="font-semibold">{draft.id?'Ubah Menu':'Tambah Menu'}</h4>
     <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
       <label className="text-sm font-medium">Nama Menu<input className={field} required maxLength={120} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
       <label className="text-sm font-medium">Kategori<PremiumSelect aria-label="Kategori menu" required value={draft.category_id} onChange={e=>setDraft({...draft,category_id:e.target.value})}><option value="">Pilih kategori</option>{catalog.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</PremiumSelect></label>
       <label className="text-sm font-medium">Harga Jual (Rp)<input className={field} required inputMode="numeric" pattern="[0-9]+" value={draft.price} onChange={e=>setDraft({...draft,price:e.target.value})}/></label>
       <label className="text-sm font-medium">Status<PremiumSelect aria-label="Status menu" value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value as Status})}>{Object.entries(statuses).map(([s,label])=><option key={s} value={s}>{label}</option>)}</PremiumSelect></label>
       <label className="text-sm font-medium sm:col-span-2">Deskripsi<textarea className={field} rows={3} maxLength={600} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label>
       <label className="text-sm font-medium sm:col-span-2">Foto Produk<input className={field} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]??null)}/><span className="text-xs font-normal text-[var(--premium-muted)]">JPG, PNG, WebP · Maks. 2 MB</span></label>
       {draft.photo_path&&<div className="max-w-40"><MenuImage path={draft.photo_path} name={draft.name}/><Button type="button" variant="outline" size="sm" onClick={()=>{setDraft({...draft,photo_path:null});setFile(null);}}>Lepas Foto</Button></div>}
     </fieldset>
     <div className="flex justify-end gap-2"><Button variant="outline" type="button" disabled={busy} onClick={()=>{setDraft(null);setFile(null);}}>Batal</Button><Button type="submit" disabled={busy}>{busy?'Menyimpan…':'Simpan Menu'}</Button></div>
   </form>}
   <div className="grid gap-2 sm:grid-cols-3">
     <input aria-label="Cari menu" placeholder="Cari menu…" className={field} value={search} onChange={e=>setSearch(e.target.value)}/>
     <PremiumSelect aria-label="Filter kategori" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Semua Kategori</option>{catalog.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</PremiumSelect>
     <PremiumSelect aria-label="Filter status" value={filter} onChange={e=>setFilter(e.target.value as Status|'')}><option value="">Semua Status</option>{Object.entries(statuses).filter(([s])=>s!=='INACTIVE'||(canManage&&!preview)).map(([s,label])=><option key={s} value={s}>{label}</option>)}</PremiumSelect>
   </div>
   {preview&&<p className="text-sm font-medium">Pratinjau pelanggan — pemesanan belum aktif.</p>}
   {!visible.length?<div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-[var(--premium-line)] p-8 text-center text-[var(--premium-muted)]"><UtensilsCrossed className="size-7"/><p>{catalog.items.length?'Tidak ada menu yang sesuai filter.':'Belum ada menu.'}</p></div>:
   <div className="grid grid-cols-1 gap-3 min-[440px]:grid-cols-2 lg:grid-cols-3">
     {visible.map(item=><article key={item.id} className="flex min-w-0 flex-col rounded-lg border border-[var(--premium-line)] bg-[var(--premium-surface)]"><MenuImage path={item.photo_path} name={item.name}/><div className="flex flex-1 flex-col gap-2 p-3"><div className="flex items-start justify-between gap-2"><span className="text-xs text-[var(--premium-muted)]">{categoryName(item.category_id)}</span><span className={'rounded-full px-2 py-1 text-xs '+(item.status==='AVAILABLE'?'bg-[color-mix(in_oklab,var(--premium-success)_12%,var(--premium-paper))] text-[var(--premium-success)]':item.status==='SOLD_OUT'?'bg-[var(--premium-highlight)] text-[var(--premium-ink)]':'bg-[var(--premium-paper)] text-[var(--premium-muted)]')}>{statuses[item.status]}</span></div><h4 className="break-words font-semibold">{item.name}</h4>{item.description&&<p className="break-words text-sm text-[var(--premium-muted)]">{item.description}</p>}<p className="mt-auto font-semibold text-[var(--gold-krem)]">{money(item.price)}</p>{!preview&&(canManage||canStock)&&<div className="flex flex-wrap gap-2">{canManage&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>beginItem(item)}><Pencil className="size-4"/> Ubah</Button>}{canStock&&item.status!=='INACTIVE'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>setStatus(item)}>{item.status==='AVAILABLE'?'Tandai Habis':'Tandai Tersedia'}</Button>}</div>}</div></article>)}
   </div>}
 </div>;
}
