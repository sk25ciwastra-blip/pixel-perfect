import { newYearExtendAllowed } from '@/lib/year-end-pricing';
import '@/components/check-in-reference.css';
import { useEffect, useRef, useState } from 'react';
import { FileText, BedDouble, Info, Layers } from 'lucide-react';
import { PopupResultHeader } from '@/components/popup-result-layout';
import { ReceiptPaymentsButton } from '@/components/receipt-actions';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { PremiumSelect } from '@/components/premium-select';
import { RupiahInput } from '@/components/rupiah-input';
import { rpc } from '@/lib/data-live';
import { rupiah } from '@/lib/data-contoh';
import { extraGuestAktif } from '@/lib/feature-flags';
import { TambahTamuAction } from '@/components/tambah-tamu-action';
import { tanggalWaktuKamarWib } from '@/lib/room-status-time';

type Method = 'Cash' | 'QRIS' | 'Transfer';
type Stay = { id:string; transaction_number:string; room_id:string; guest_count:number; status:string; ends_at:string|null; demo_archived_at?:string|null };
type Quote = { old_deadline:string; new_deadline:string; move_fee:number; extend_fee:number; guest_fee:number; total:number; guest_count:number };
type SavedQuote = Quote & { payment_ids: unknown[]; request_id: string };
function validSavedQuote(value: unknown): value is SavedQuote {
  if (!validQuote(value)) return false;
  const result = value as Partial<SavedQuote>;
  return Array.isArray(result.payment_ids) && typeof result.request_id === 'string';
}
type Props = {
  stay:Stay; guestName:string; roomName:string;
  rooms:Array<{id:string; room_number:string; room_type_id:string; active:boolean; status:string}>;
  roomTypes:Array<{id:string; name:string; active:boolean}>;
  packages:Array<{id:string; name:string; active:boolean; time_mode:string|null; duration_minutes:number}>;
  sessionId:string|null; sessionLoading:boolean; sessionError:string;
  onClose:()=>void; onSaved:()=>void|Promise<void>; onLegacyMove?:()=>void;
  onLegacyExtend:()=>void; onDetail:()=>void;
};
const methods:Method[]=['Cash','QRIS','Transfer'];
function validQuote(value:unknown):value is Quote {
  if (!value || typeof value!=='object') return false;
  const q=value as Quote;
  return [q.move_fee,q.extend_fee,q.guest_fee,q.total].every(n=>Number.isSafeInteger(n)&&n>=0)
    && q.total===q.move_fee+q.extend_fee+q.guest_fee && Number.isFinite(Date.parse(q.new_deadline));
}
export function StayActionsDialog({stay,guestName,roomName,rooms,roomTypes,packages,sessionId,sessionLoading,sessionError,onClose,onSaved,onLegacyMove,onLegacyExtend,onDetail}:Props) {
  const [packageId,setPackageId]=useState('');
  const [typeId,setTypeId]=useState('');
  const [roomId,setRoomId]=useState('');
  const [added,setAdded]=useState('0');
  const [reason,setReason]=useState('');
  const [confirmation,setConfirmation]=useState('');
  const [first,setFirst]=useState<Method|''>('');
  const [second,setSecond]=useState<Method|''>('');
  const [split,setSplit]=useState('');
  const [quote,setQuote]=useState<Quote|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [unavailable,setUnavailable]=useState(false);
  const [busy,setBusy]=useState(false);
  const [attempt,setAttempt]=useState<Record<string,unknown>|null>(null);
  const [saved,setSaved]=useState<SavedQuote|null>(null);
  const [proofBusy,setProofBusy]=useState(false);
  const [proofMessage,setProofMessage]=useState('');
  const submitting=useRef(false);
  const selected=Boolean(packageId||roomId||Number(added));
  const allowExtra=typeof window!=='undefined'&&extraGuestAktif(window.location.hostname);
  const roomTypeOrder=['standard','superior a','superior b','deluxe'];
  const destinationTypes=roomTypes.filter(t=>t.active&&roomTypeOrder.includes(t.name.trim().toLowerCase())).sort((a,b)=>roomTypeOrder.indexOf(a.name.trim().toLowerCase())-roomTypeOrder.indexOf(b.name.trim().toLowerCase()));
  const roomOptions=rooms.filter(r=>r.active&&r.status==='ready'&&r.id!==stay.room_id&&Boolean(typeId)&&r.room_type_id===typeId);
  const requestInputs={_transaction_id:stay.id,_package_id:packageId||null,_target_room_id:roomId||null,_add_count:Number(added)};
  useEffect(()=>{
    if(attempt||saved) return;
    let active=true;
    setQuote(null); setError(''); setLoading(true);
    void (async()=>{
      try {
        const result=await rpc('quote_stay_actions',{_transaction_id:stay.id,_package_id:packageId||null,_target_room_id:roomId||null,_add_count:Number(added)});
        if(!active)return;
        if(result.error){
          const missing=['PGRST202','42883'].includes((result.error as {code?:string}).code??'');
          setUnavailable(missing);
          if(selected||missing)setError(missing?'Tindakan gabungan belum diaktifkan. Gunakan tindakan lama di bawah.':result.error.message);
          return;
        }
        setUnavailable(false);
        if(validQuote(result.data))setQuote(result.data);
        else if(selected)setError('Rincian tarif resmi tidak valid.');
      }catch{if(active)setError('Gagal memeriksa rincian resmi.');}
      finally{if(active)setLoading(false);}
    })();
    return()=>{active=false;};
  },[stay.id,packageId,roomId,added,selected,attempt,saved]);
  const due=quote?.total??0;
  const invalidPayment=due>0&&(!first||!sessionId||sessionLoading||Boolean(sessionError)|| (second!==''&&(second===first||!Number.isSafeInteger(Number(split))||Number(split)<=0||Number(split)>=due)));
  const incompleteMove=Boolean(typeId&&!roomOptions.some(r=>r.id===roomId));
  const invalidMove=incompleteMove||Boolean(roomId&&(confirmation!==stay.transaction_number||reason.trim().length<10||reason.trim().length>500));
  async function submit(){
    if(submitting.current||saved||(!attempt&&(!selected||!quote||loading||invalidPayment||invalidMove)))return;
    let args=attempt;
    if(!args&&quote){
      const payments=due===0?[]:second?[{method:first,amount:Number(split)},{method:second,amount:due-Number(split)}]:[{method:first,amount:due}];
      args={...requestInputs,_quote:quote,_payments:payments,_session_id:due>0?sessionId:null,_request_id:crypto.randomUUID(),_confirmation:roomId?confirmation:'',_reason:roomId?reason.trim():''};
      setAttempt(args);
    }
    if(!args)return;
    submitting.current=true;setBusy(true);setError('');
    try{
      const result=await rpc('manage_stay_actions',args);
      if(result.error){
        setError(result.error.message+' — Periksa detail jika hasil belum pasti. Ulangi hanya dengan permintaan yang sama.');
        return;
      }
      if(!validSavedQuote(result.data)||result.data.request_id!==args['_request_id']){
        setError('Hasil belum dapat dipastikan. Periksa Detail Transaksi; jangan mencatat pembayaran baru.');return;
      }
      setSaved(result.data); void onSaved();
    }catch{setError('Koneksi terputus. Jangan bayar ulang; coba konfirmasi permintaan yang sama.');}
    finally{submitting.current=false;setBusy(false);}
  }
  async function downloadProof(){
    if(!saved||proofBusy)return;
    setProofBusy(true);setProofMessage('');
    try{
      const {downloadStayActionsProof}=await import('@/lib/stay-actions-proof');
      await downloadStayActionsProof(stay.id,stay.transaction_number,saved);
      setProofMessage('PDF A5 disiapkan. Periksa folder unduhan.');
    }catch(e){setProofMessage(e instanceof Error?e.message:'PDF belum tersedia. Pembayaran tidak perlu diulang.');}
    finally{setProofBusy(false);}
  }
  const proofIds=saved?.payment_ids.filter((id):id is string=>typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id))??[];
  const locked=Boolean(attempt)||busy;
  return <Dialog open onOpenChange={open=>{if(!open&&!busy&&!attempt)onClose();}}>
    <DialogContent hideCloseButton onInteractOutside={event=>event.preventDefault()} onEscapeKeyDown={event=>event.preventDefault()} className={saved?"cib-popup cib-radix-result":"checkin-reference ci-uppercase stay-actions-reference !max-w-[780px] max-h-[90dvh] overflow-y-auto gap-0 w-[calc(100%_-_1.5rem)]"}>
      {saved?<PopupResultHeader title="Penyesuaian Layanan Berhasil" subtitle={guestName+' · Kamar '+roomName} number={stay.transaction_number} heading={<DialogTitle>Penyesuaian Layanan Berhasil!</DialogTitle>} description={<DialogDescription className="cib-subtitle">{guestName} · Kamar {roomName}</DialogDescription>}/>:<DialogHeader className="ci-header text-left !gap-0 !space-y-0"><div className="ci-header-top"><p>OPERASIONAL / TRANSAKSI LANJUTAN</p></div><div className="ci-header-title"><DialogTitle>Penyesuaian Layanan</DialogTitle><span className="ci-header-id">{stay.transaction_number}</span></div><DialogDescription className="sr-only">Sesuaikan kebutuhan menginap tamu.</DialogDescription></DialogHeader>}
      {saved?<div className="cib-result-body">
        <dl className="cib-details cib-summary">
          {roomId&&<div><dt>Pindah kamar</dt><dd>{roomName} → {rooms.find(r=>r.id===roomId)?.room_number??'Kamar tujuan'} · {rupiah(saved.move_fee)}</dd></div>}
          {packageId&&<div><dt>Extend</dt><dd>{packages.find(p=>p.id===packageId)?.name} · {rupiah(saved.extend_fee)}</dd></div>}
          {Number(added)>0&&<div><dt>Tambah tamu</dt><dd>{added} · {rupiah(saved.guest_fee)}</dd></div>}
          <div><dt>Check-out sebelumnya</dt><dd>{tanggalWaktuKamarWib(saved.old_deadline)}</dd></div>
          <div><dt>Check-out terbaru</dt><dd>{tanggalWaktuKamarWib(saved.new_deadline)}</dd></div>
          {saved.total>0&&(second
            ? <><div><dt>{first}</dt><dd>{rupiah(Number(split))}</dd></div><div><dt>{second}</dt><dd>{rupiah(saved.total-Number(split))}</dd></div></>
            : <div><dt>Metode pembayaran</dt><dd>{first} · {rupiah(saved.total)}</dd></div>)}
        </dl>
        <div className="cib-total"><Layers/><span>Total tambahan</span><strong>{rupiah(saved.total)}</strong></div>
        {saved.total>0&&<div className="cib-proof-grid">
          {proofIds.length>0&&proofIds.length===saved.payment_ids.length
            ? <ReceiptPaymentsButton paymentIds={proofIds} label="Cetak Struk 58 mm" oneReceipt/>
            : <p role="alert" className="cib-status">Referensi pembayaran belum lengkap. Periksa Detail Transaksi; jangan ulangi pembayaran.</p>}
          <Button className="cib-digital" disabled={proofBusy} onClick={()=>void downloadProof()}><FileText className="size-4"/>{proofBusy?'Menyiapkan…':'Unduh PDF A5'}</Button>
        </div>}
        {saved.total===0&&<p className="cib-status">Tidak ada pembayaran tambahan baru.</p>}
        {proofMessage&&<p role="status" className="cib-status">{proofMessage}</p>}
        <div className="cib-result-footer"><Button className="cib-digital" onClick={onClose}>Selesai</Button><Button variant="outline" className="cib-secondary" onClick={onDetail}>Lihat Detail</Button></div>
      </div>:<div className="ci-form !p-3 space-y-2 normal-case">
        <div className="grid grid-cols-2 sm:grid-cols-[1fr_0.6fr_1.4fr] gap-2 rounded-lg border border-[#dbc7a8] px-3 py-2 text-sm"><div className="min-w-0"><span className="block text-xs font-bold uppercase">Nama Tamu</span><strong className="break-words">{guestName}</strong></div><div><span className="block text-xs font-bold uppercase">No. Kamar</span><strong>{roomName}</strong></div><div className="col-span-2 sm:col-span-1 min-w-0 rounded-md border border-[#dbc7a8] bg-[#f8e9cd] px-3 py-1.5"><span className="block text-xs font-bold uppercase">Check-out saat ini</span><strong className="break-words">{tanggalWaktuKamarWib(stay.ends_at)}</strong></div></div>
        <div className="ci-grid">
          <section className="ci-pane !p-3 space-y-2">
            <h3><BedDouble/>Rincian Menginap</h3>
            <label className="!grid !grid-cols-1 !gap-1 text-sm font-semibold"><span className="uppercase">Extend</span>
              <PremiumSelect aria-label="Extend" value={packageId} disabled={locked||unavailable} onChange={e=>setPackageId(e.target.value)}>
                <option value="">Pilih paket Extend</option>{packages.filter(p=>p.active&&p.duration_minutes>0&&['duration','duration_midnight_cap'].includes(p.time_mode??'')&&newYearExtendAllowed(p.duration_minutes,stay.ends_at)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
              </PremiumSelect>
            </label>
            <label className="!grid !grid-cols-1 !gap-1 text-sm font-semibold"><span className="uppercase">Tipe kamar tujuan</span>
              <PremiumSelect aria-label="Tipe kamar tujuan" value={typeId} disabled={locked||unavailable} onChange={e=>{setTypeId(e.target.value);setRoomId('');}}>
                <option value="">Pilih tipe kamar tujuan</option>{destinationTypes.map(t=>{const available=rooms.some(r=>r.active&&r.status==='ready'&&r.id!==stay.room_id&&r.room_type_id===t.id);return <option key={t.id} value={t.id} disabled={!available}>{t.name}{available?'':' — Tidak ada kamar siap'}</option>;})}
              </PremiumSelect>
            </label>
            <label className="!grid !grid-cols-1 !gap-1 text-sm font-semibold"><span className="uppercase">No. Kamar tujuan</span>
              <PremiumSelect aria-label="No. Kamar tujuan" value={roomId} disabled={locked||unavailable||!typeId||roomOptions.length===0} onChange={e=>setRoomId(e.target.value)}>
                <option value="">Pilih nomor kamar tujuan</option>{roomOptions.map(r=><option key={r.id} value={r.id}>{r.room_number} — {roomTypes.find(t=>t.id===r.room_type_id)?.name}</option>)}
              </PremiumSelect>
            </label>
            {!typeId&&<p className="text-xs italic text-muted-foreground">Pilih tipe kamar terlebih dahulu jika ingin pindah kamar.</p>}
            {typeId&&roomOptions.length===0&&<p role="status" className="text-xs italic text-muted-foreground">Tidak ada kamar siap pada tipe ini. Pilih tipe lain atau kosongkan pilihan tipe untuk melanjutkan tanpa pindah kamar.</p>}
            {typeId&&roomOptions.length>0&&!roomId&&<p className="text-xs italic text-muted-foreground">Pilih nomor kamar untuk melanjutkan pindah kamar.</p>}
            <label className="!grid !grid-cols-1 !gap-1 text-sm font-semibold"><span className="uppercase">Tambah tamu ({stay.guest_count} saat ini)</span>
              <PremiumSelect aria-label="Tambah tamu" value={added} disabled={locked||unavailable||!allowExtra} onChange={e=>setAdded(e.target.value)}>
                {Array.from({length:Math.max(1,21-stay.guest_count)},(_,i)=><option key={i} value={i}>{i===0?'Pilih jumlah tamu tambahan':i+' tamu'}</option>)}
              </PremiumSelect>
            </label>
          </section>
          <section className="ci-pane !p-3 space-y-2">
            <h3><FileText/>Ringkasan Perubahan</h3>
            {quote?<dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-2"><dt>Checkout baru</dt><dd>{tanggalWaktuKamarWib(quote.new_deadline)}</dd></div>
              <div className="flex justify-between"><dt>Extend</dt><dd>{rupiah(quote.extend_fee)}</dd></div>
              <div className="flex justify-between"><dt>Pindah kamar</dt><dd>{rupiah(quote.move_fee)}</dd></div>
              <div className="flex justify-between"><dt>Tambah tamu</dt><dd>{rupiah(quote.guest_fee)}</dd></div>
              <div className="flex justify-between rounded-lg bg-[#f8e9cd] p-3 font-bold"><dt>Total tambahan</dt><dd>{rupiah(due)}</dd></div>
            </dl>:<p className="text-sm">{loading?'Memeriksa tarif resmi…':'Rincian biaya akan diperbarui sesuai tindakan yang dipilih.'}</p>}
            {quote&&due>0&&<>
              <label className="!grid !grid-cols-1 !gap-1 text-sm font-semibold"><span className="uppercase">Metode pembayaran</span>
                <PremiumSelect aria-label="Metode pembayaran" value={first} disabled={locked} onChange={e=>{setFirst(e.target.value as Method|'');setSecond('');setSplit('');}}><option value="">Pilih metode</option>{methods.map(m=><option key={m}>{m}</option>)}</PremiumSelect>
              </label>
              <label className="!grid !grid-cols-1 !gap-1 text-sm font-semibold"><span className="uppercase">Metode kedua (opsional)</span>
                <PremiumSelect aria-label="Metode kedua" value={second} disabled={locked||!first} onChange={e=>{setSecond(e.target.value as Method|'');setSplit('');}}><option value="">Tidak ada</option>{methods.filter(m=>m!==first).map(m=><option key={m}>{m}</option>)}</PremiumSelect>
              </label>
              {second&&<label className="block text-sm">Nominal {first}<RupiahInput value={split} disabled={locked} onChange={setSplit}/><small>{second}: {rupiah(Math.max(0,due-Number(split)))}</small></label>}
              {(!sessionId||sessionError)&&<p role="alert" className="text-sm text-destructive">{sessionError||'Pilih sesi kas aktif.'}</p>}
            </>}
          </section>
        </div>
        {roomId&&<section className="space-y-2">
          <label className="block text-sm">Alasan pindah kamar (min. 10 karakter)<input className="w-full rounded-md border bg-background p-2" value={reason} maxLength={500} disabled={locked} onChange={e=>setReason(e.target.value)}/></label>
          <label className="block text-sm">Konfirmasi ID transaksi<input className="w-full rounded-md border bg-background p-2" value={confirmation} disabled={locked} onChange={e=>setConfirmation(e.target.value)}/></label>
        </section>}
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        {unavailable&&<div className="flex flex-wrap gap-2">{onLegacyMove?<Button variant="outline" onClick={onLegacyMove}>Pindah Kamar</Button>:<p className="text-sm">Pindah kamar belum tersedia. Hubungi Owner.</p>}<Button variant="outline" onClick={onLegacyExtend}>Extend / Overtime (aturan lama)</Button><TambahTamuAction transactionId={stay.id} transactionNumber={stay.transaction_number} guestCount={stay.guest_count} status={stay.status} onSuccess={onSaved}/></div>}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 border-t border-[#dbc7a8] pt-2"><div className="min-w-0 flex-1 space-y-1"><p className="flex items-start gap-2 text-xs italic text-muted-foreground"><Info className="size-4 shrink-0 text-[#986a20]"/>Silakan pilih satu atau beberapa layanan sesuai kebutuhan menginap tamu.</p>{packageId&&roomId&&<p className="flex items-start gap-2 text-xs italic text-muted-foreground"><Info className="size-4 shrink-0 text-[#986a20]"/>Biaya pindah kamar dibebaskan apabila dilakukan bersamaan dengan Extend.</p>}</div>
        <DialogFooter className="ci-footer-actions flex-wrap !gap-2"><Button variant="outline" disabled={busy} onClick={attempt?onDetail:onClose}>{attempt?'Periksa Detail':'Batal'}</Button><Button disabled={busy||unavailable||(!attempt&&(!selected||!quote||invalidPayment||invalidMove||loading))} className="!bg-[var(--checkin-button)] !text-[var(--checkin-ink)]" onClick={()=>void submit()}>{busy?'Memproses…':attempt?'Coba lagi (permintaan sama)':'Simpan Penyesuaian'}</Button></DialogFooter></div>
      </div>}
    </DialogContent>
  </Dialog>;
}
