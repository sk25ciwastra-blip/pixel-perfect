import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileText } from 'lucide-react';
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
    <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{saved?'Tindakan Menginap Berhasil':'Tindakan Menginap'}</DialogTitle><DialogDescription>{stay.transaction_number} · {guestName} · {roomName}</DialogDescription></DialogHeader>
      {saved?<div className="space-y-3">
        <CheckCircle2 className="mx-auto size-12 text-green-600" aria-hidden="true"/>
        {roomId&&<p>Pindah kamar: {roomName} → {rooms.find(r=>r.id===roomId)?.room_number??'Kamar tujuan'} · {rupiah(saved.move_fee)}</p>}
        {packageId&&<p>Extend: {packages.find(p=>p.id===packageId)?.name} · {rupiah(saved.extend_fee)}</p>}
        {Number(added)>0&&<p>Tambah tamu: {added} · {rupiah(saved.guest_fee)}</p>}
        <p>Check-out sebelumnya: {tanggalWaktuKamarWib(saved.old_deadline)}</p>
        <p>Check-out terbaru: {tanggalWaktuKamarWib(saved.new_deadline)}</p>
        <p className="font-semibold">Total tambahan: {rupiah(saved.total)}</p>
        {saved.total>0&&(second
          ? <div><p>Pembayaran dua metode:</p><p>{first}: {rupiah(Number(split))}</p><p>{second}: {rupiah(saved.total-Number(split))}</p></div>
          : <p>Metode pembayaran: {first} · {rupiah(saved.total)}</p>)}
        {saved.total>0&&<div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={proofBusy} onClick={()=>void downloadProof()}><FileText className="size-4"/>{proofBusy?'Menyiapkan…':'Unduh PDF A5'}</Button>
          {proofIds.length>0&&proofIds.length===saved.payment_ids.length
            ? <ReceiptPaymentsButton paymentIds={proofIds} label="Cetak Struk 58 mm" oneReceipt/>
            : <p className="text-sm">Referensi pembayaran belum lengkap. Periksa Detail Transaksi; jangan ulangi pembayaran.</p>}
        </div>}
        {saved.total===0&&<p className="text-sm">Tidak ada pembayaran tambahan baru.</p>}
        {proofMessage&&<p role="status" className="text-sm">{proofMessage}</p>}
        <DialogFooter><Button variant="outline" onClick={onDetail}>Lihat Detail</Button><Button onClick={onClose}>Selesai</Button></DialogFooter>
      </div>:<>
        <div className="grid gap-4 sm:grid-cols-2">
          <section className="rounded-xl border p-3 space-y-3">
            <h3 className="font-bold">Rincian Menginap</h3>
            <p className="text-sm">Check-out saat ini: {tanggalWaktuKamarWib(stay.ends_at)}</p>
            <label className="block text-sm font-semibold">Extend
              <PremiumSelect aria-label="Extend" value={packageId} disabled={locked||unavailable} onChange={e=>setPackageId(e.target.value)}>
                <option value="">Pilih paket Extend</option>{packages.filter(p=>p.active&&p.duration_minutes>0&&['duration','duration_midnight_cap'].includes(p.time_mode??'')).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
              </PremiumSelect>
            </label>
            <label className="block text-sm font-semibold">Tipe kamar tujuan
              <PremiumSelect aria-label="Tipe kamar tujuan" value={typeId} disabled={locked||unavailable} onChange={e=>{setTypeId(e.target.value);setRoomId('');}}>
                <option value="">Pilih tipe kamar tujuan</option>{destinationTypes.map(t=>{const available=rooms.some(r=>r.active&&r.status==='ready'&&r.id!==stay.room_id&&r.room_type_id===t.id);return <option key={t.id} value={t.id} disabled={!available}>{t.name}{available?'':' — Tidak ada kamar siap'}</option>;})}
              </PremiumSelect>
            </label>
            <label className="block text-sm font-semibold">No. Kamar tujuan
              <PremiumSelect aria-label="No. Kamar tujuan" value={roomId} disabled={locked||unavailable||!typeId||roomOptions.length===0} onChange={e=>setRoomId(e.target.value)}>
                <option value="">Pilih nomor kamar tujuan</option>{roomOptions.map(r=><option key={r.id} value={r.id}>{r.room_number} — {roomTypes.find(t=>t.id===r.room_type_id)?.name}</option>)}
              </PremiumSelect>
            </label>
            {!typeId&&<p className="text-xs text-muted-foreground">Pilih tipe kamar terlebih dahulu jika ingin pindah kamar.</p>}
            {typeId&&roomOptions.length===0&&<p role="status" className="text-sm text-muted-foreground">Tidak ada kamar siap pada tipe ini. Pilih tipe lain atau kosongkan pilihan tipe untuk melanjutkan tanpa pindah kamar.</p>}
            {typeId&&roomOptions.length>0&&!roomId&&<p className="text-sm text-muted-foreground">Pilih nomor kamar untuk melanjutkan pindah kamar.</p>}
            <label className="block text-sm font-semibold">Tambah tamu ({stay.guest_count} saat ini)
              <PremiumSelect aria-label="Tambah tamu" value={added} disabled={locked||unavailable||!allowExtra} onChange={e=>setAdded(e.target.value)}>
                {Array.from({length:Math.max(1,21-stay.guest_count)},(_,i)=><option key={i} value={i}>{i===0?'Pilih jumlah tamu tambahan':i+' tamu'}</option>)}
              </PremiumSelect>
            </label>
          </section>
          <section className="rounded-xl border p-3 space-y-3">
            <h3 className="font-bold">Ringkasan Perubahan</h3>
            {quote?<dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-2"><dt>Checkout baru</dt><dd>{tanggalWaktuKamarWib(quote.new_deadline)}</dd></div>
              <div className="flex justify-between"><dt>Extend</dt><dd>{rupiah(quote.extend_fee)}</dd></div>
              <div className="flex justify-between"><dt>Pindah kamar</dt><dd>{rupiah(quote.move_fee)}</dd></div>
              <div className="flex justify-between"><dt>Tambah tamu</dt><dd>{rupiah(quote.guest_fee)}</dd></div>
              <div className="flex justify-between border-t pt-2 font-bold"><dt>Total tambahan</dt><dd>{rupiah(due)}</dd></div>
            </dl>:<p className="text-sm">{loading?'Memeriksa tarif resmi…':'Pilih tindakan untuk melihat rincian.'}</p>}
            {packageId&&roomId&&<p className="text-sm">Biaya pindah kamar gratis jika bersamaan dengan Extend.</p>}
            {quote&&due>0&&<>
              <label className="block text-sm font-semibold">Metode pembayaran
                <PremiumSelect aria-label="Metode pembayaran" value={first} disabled={locked} onChange={e=>{setFirst(e.target.value as Method|'');setSecond('');setSplit('');}}><option value="">Pilih metode</option>{methods.map(m=><option key={m}>{m}</option>)}</PremiumSelect>
              </label>
              <label className="block text-sm font-semibold">Metode kedua (opsional)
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
        <DialogFooter><Button variant="outline" disabled={busy} onClick={attempt?onDetail:onClose}>{attempt?'Periksa Detail':'Batal'}</Button><Button disabled={busy||unavailable||(!attempt&&(!selected||!quote||invalidPayment||invalidMove||loading))} onClick={()=>void submit()}>{busy?'Memproses…':attempt?'Coba lagi (permintaan sama)':'Simpan Tindakan'}</Button></DialogFooter>
      </>}
    </DialogContent>
  </Dialog>;
}
