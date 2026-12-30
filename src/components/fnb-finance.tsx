import {useEffect,useRef,useState} from 'react';
import {fnbCall,money,errorMessage} from '@/lib/fnb-guest';
import {PremiumSelect} from '@/components/premium-select';
import {PremiumDateTime} from '@/components/premium-date-time';
import {usePremiumConfirmation} from '@/components/premium-confirmation';
import {FnbReceiptActions} from '@/components/fnb-receipts';
type Sale={order_id:string;number:string;room:string;total:number;method:'CASH'|'QRIS';paid_at:string;actor_name:string};
type Expense={id:string;description:string;amount:number;method:'CASH'|'TRANSFER';posted_at:string;actor_name:string;bank_label?:string;reversed?:boolean;reason?:string};
type Bank={id:string;label:string;number:string;active:boolean};
type Report={date:string;sales:Sale[];expenses:Expense[];reversals:Expense[];banks:Bank[]};
const today=()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>p.find(x=>x.type===k)?.value).join('-');};
const time=(v:string)=>new Date(v).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',timeStyle:'short',dateStyle:'short'});
const field='w-full rounded-md border border-[var(--premium-line)] bg-[var(--premium-surface)] px-3 py-2 text-sm';
const btn='rounded-lg border border-[var(--premium-line)] px-3 py-2 text-sm font-semibold disabled:opacity-50';
const sum=<T,>(rows:T[],pick:(r:T)=>number)=>rows.reduce((a,r)=>a+pick(r),0);
type ExpenseRequest={_request:string;_description:string;_amount:number;_method:string;_bank:string|null};
export function FnbFinance({owner,summary=false,section='all'}:{owner:boolean;summary?:boolean;section?:'all'|'expenses'|'report'|'settings'}){
 const confirm=usePremiumConfirmation();
 const [date,setDate]=useState(today),[report,setReport]=useState<Report|null>(null),[error,setError]=useState(''),[readError,setReadError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[version,setVersion]=useState(0);
 const [description,setDescription]=useState(''),[amount,setAmount]=useState(''),[method,setMethod]=useState(''),[bank,setBank]=useState(''),[bankLabel,setBankLabel]=useState(''),[bankNumber,setBankNumber]=useState(''),[reverseId,setReverseId]=useState(''),[reason,setReason]=useState('');
 const [pending,setPending]=useState<ExpenseRequest|null>(null);
 const lock=useRef(false);
 useEffect(()=>{
  let active=true,pendingRefresh=false;
  setLoading(true);setReport(null);setReadError('');
  const refresh=async()=>{if(pendingRefresh||lock.current)return;const current=summary||section==='settings'?today():date;if(current!==date){setDate(current);return;}pendingRefresh=true;
   try{const r=await fnbCall<Report>('fnb_finance_day',{_date:date});if(active&&!lock.current){setReport(r);setReadError('');}}
   catch(e){if(active&&!lock.current){setReport(null);setReadError(errorMessage(e));}}
   finally{pendingRefresh=false;if(active)setLoading(false);}
  };
  void refresh();const timer=window.setInterval(()=>void refresh(),15000);return()=>{active=false;window.clearInterval(timer);};
 },[summary,section,date,version]);
 useEffect(()=>{if(!pending)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[pending]);
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn();setVersion(v=>v+1);}catch(e){setError(errorMessage(e));}finally{setBusy(false);lock.current=false;}}
 function saveExpense(){
  const request=pending??{_request:crypto.randomUUID(),_description:description.trim(),_amount:Number(amount),_method:method,_bank:method==='TRANSFER'?bank:null};
  if(!pending&&(!request._description||!Number.isSafeInteger(request._amount)||request._amount<=0||request._amount>1e9||!method||(method==='TRANSFER'&&!bank)))return;
  setPending(request);
  void run(async()=>{try{await fnbCall('fnb_expense_add',request);}catch(e){if(/^(Pengeluaran tidak valid|Rekening F&B tidak aktif|Akses ditolak)$/.test(errorMessage(e)))setPending(null);throw e;}setPending(null);setDescription('');setAmount('');setMethod('');setBank('');setDate(today());});
 }
 const cash=report?sum(report.sales.filter(s=>s.method==='CASH'),s=>s.total):0;
 const qris=report?sum(report.sales.filter(s=>s.method==='QRIS'),s=>s.total):0;
 const cashOut=report?sum(report.expenses.filter(e=>e.method==='CASH'),e=>e.amount):0;
 const bankOut=report?sum(report.expenses.filter(e=>e.method==='TRANSFER'),e=>e.amount):0;
 const cashBack=report?sum(report.reversals.filter(e=>e.method==='CASH'),e=>e.amount):0;
 const bankBack=report?sum(report.reversals.filter(e=>e.method==='TRANSFER'),e=>e.amount):0;
 return <section className="space-y-4 min-w-0">
  <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="font-semibold">{summary?'Ringkasan hari ini':section==='expenses'?'Pengeluaran F&B':section==='settings'?'Rekening F&B':'Laporan harian F&B'}</h3><p className="text-sm text-muted-foreground">Tanggal pembayaran dan pencatatan WIB · terpisah dari sesi kas Homestay.</p></div>{!summary&&section!=='settings'&&<label className="text-sm">Tanggal<PremiumDateTime type="date" aria-label="Tanggal laporan F&B WIB" className={field} value={date} max={today()} disabled={busy||!!pending} onChange={e=>{if(e.target.value)setDate(e.target.value);}}/></label>}</div>
  {readError&&<p role="alert" className="text-sm">{readError} · Akan mencoba kembali secara otomatis.</p>}
  {error&&<p role="alert" className="rounded-lg border border-red-500/40 p-3 text-sm">{error}</p>}
  {loading?<p role="status">Memuat laporan F&B…</p>:!report?<p>Data belum dapat diverifikasi. Tidak menampilkan angka perkiraan.</p>:<>
   {section!=='settings'&&section!=='expenses'&&<><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{(summary?[['Omzet hari ini',cash+qris],['Pesanan terbayar',report.sales.length],['Pengeluaran bersih',cashOut+bankOut-cashBack-bankBack],['Penerimaan bersih',cash+qris-cashOut-bankOut+cashBack+bankBack]]:[['Omzet F&B',cash+qris],['CASH diterima',cash],['QRIS diterima',qris],['Pengeluaran cash',cashOut],['Pengeluaran transfer',bankOut],['Pembalik pengeluaran',cashBack+bankBack],['Arus cash bersih tercatat',cash-cashOut+cashBack],['Penerimaan dikurangi pengeluaran tercatat',cash+qris-cashOut-bankOut+cashBack+bankBack]]).map(([label,value])=><div key={label} className="rounded-xl border border-[var(--premium-line)] p-3"><p className="text-xs">{label}</p><strong className="break-words">{label==='Pesanan terbayar'?value:money(Number(value))}</strong></div>)}</div>
   <p className="text-xs text-muted-foreground">Arus cash bukan saldo fisik laci kas; angka bersih bukan laba. Tidak ada komisi dan closing F&B.</p></>}
   {!summary&&<>
    {(section==='all'||section==='report')&&<section className="space-y-3"><h4 className="font-semibold">Penjualan ({report.sales.length})</h4>{!report.sales.length&&<p className="text-sm">Tidak ada pembayaran tercatat.</p>}{report.sales.map(s=><article key={s.order_id} className="rounded-lg border border-[var(--premium-line)] p-3 space-y-2"><div className="flex flex-wrap justify-between gap-2"><strong>{s.number} · Kamar {s.room}</strong><strong>{money(s.total)} · {s.method}</strong></div><p className="text-xs">{time(s.paid_at)} WIB · {s.actor_name}</p><FnbReceiptActions orderId={s.order_id}/></article>)}</section>}
    {(section==='all'||section==='expenses')&&<section className="space-y-3"><h4 className="font-semibold">Catat Pengeluaran F&B</h4><p className="text-sm">Pengeluaran dicatat untuk hari ini WIB, bukan tanggal laporan pilihan.</p>
     <div className="grid gap-2 sm:grid-cols-2"><label>Keterangan<input className={field} maxLength={250} value={description} disabled={busy||!!pending} onChange={e=>setDescription(e.target.value)}/></label><label>Nominal (Rp)<input className={field} inputMode="numeric" value={amount} disabled={busy||!!pending} onChange={e=>setAmount(e.target.value.replace(/\D/g,''))}/></label><label>Metode<PremiumSelect aria-label="Metode pengeluaran F&B" className={field} value={method} disabled={busy||!!pending} onChange={e=>{setMethod(e.target.value);setBank('');}}><option value="">Pilih metode</option><option value="CASH">CASH</option><option value="TRANSFER">TRANSFER</option></PremiumSelect></label>{method==='TRANSFER'&&<label>Rekening F&B<PremiumSelect aria-label="Rekening pengeluaran F&B" className={field} value={bank} disabled={busy||!!pending} onChange={e=>setBank(e.target.value)}><option value="">Pilih rekening</option>{report.banks.filter(b=>b.active).map(b=><option key={b.id} value={b.id}>{b.label} · {b.number}</option>)}</PremiumSelect></label>}</div>
     <button className={btn} disabled={busy||(!pending&&(!description.trim()||Number(amount)<=0||Number(amount)>1e9||!method||(method==='TRANSFER'&&!bank)))} onClick={saveExpense}>{pending?'Coba lagi pengiriman yang sama':'Catat Pengeluaran'}</button>{pending&&<p className="text-xs">Pengiriman belum terkonfirmasi. Jangan pindah halaman atau membuat pengeluaran pengganti sebelum status diketahui.</p>}
     {report.expenses.map(e=><article key={e.id} className="rounded-lg border border-[var(--premium-line)] p-3 space-y-2"><div className="flex flex-wrap justify-between gap-2"><strong>{e.description}</strong><strong>{money(e.amount)} · {e.method}</strong></div><p className="text-xs">{time(e.posted_at)} WIB · {e.actor_name} {e.bank_label??''} {e.reversed?'· Sudah dikoreksi':''}</p>{owner&&!e.reversed&&(reverseId===e.id?<div className="space-y-2"><label>Alasan koreksi<input className={field} maxLength={250} value={reason} disabled={busy||!!pending} onChange={x=>setReason(x.target.value)}/></label><button className={btn} disabled={busy||!!pending||!reason.trim()} onClick={()=>void run(async()=>{await fnbCall('fnb_expense_reverse',{_id:e.id,_reason:reason});setReverseId('');setReason('');})}>Catat Pembalik Hari Ini</button><button className={btn} disabled={busy} onClick={()=>setReverseId('')}>Batal</button></div>:<button className={btn} disabled={busy||!!pending} onClick={()=>{setReverseId(e.id);setReason('');}}>Koreksi Pengeluaran</button>)}</article>)}
     {report.reversals.map(e=><article key={e.id} className="rounded-lg border border-[var(--premium-line)] p-3"><strong>Pembalik: {e.description} · {money(e.amount)} · {e.method}</strong><p className="text-xs">{time(e.posted_at)} WIB · {e.actor_name} · {e.reason}</p></article>)}
    </section>}
    {owner&&(section==='all'||section==='settings')&&<section className="space-y-3"><h4 className="font-semibold">Rekening Dapur Baturaden</h4><div className="grid gap-2 sm:grid-cols-2"><label>Nama bank / rekening<input className={field} maxLength={100} value={bankLabel} disabled={busy||!!pending} onChange={e=>setBankLabel(e.target.value)}/></label><label>Nomor rekening<input className={field} maxLength={60} value={bankNumber} disabled={busy||!!pending} onChange={e=>setBankNumber(e.target.value)}/></label></div><button className={btn} disabled={busy||!!pending||!bankLabel.trim()||!bankNumber.trim()} onClick={()=>void run(async()=>{await fnbCall('fnb_bank_add',{_label:bankLabel,_number:bankNumber});setBankLabel('');setBankNumber('');})}>Tambah Rekening</button>{report.banks.map(b=><div key={b.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-[var(--premium-line)] p-3"><span>{b.label} · {b.number} · {b.active?'Aktif':'Nonaktif'}</span><button className={btn} disabled={busy||!!pending} onClick={async()=>{if(await confirm({title:b.active?'Nonaktifkan rekening?':'Aktifkan rekening?',description:'Riwayat pengeluaran tetap tersimpan.',confirmLabel:'Konfirmasi',cancelLabel:'Batal'})!==null)void run(async()=>{await fnbCall('fnb_bank_active',{_id:b.id,_active:!b.active});});}}>{b.active?'Nonaktifkan':'Aktifkan'}</button></div>)}</section>}
   </>}
  </>}
 </section>;
}
