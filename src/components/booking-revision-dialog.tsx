import { useEffect, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { PremiumDateTime } from '@/components/premium-date-time';
import { PremiumSelect } from '@/components/premium-select';
import { Button } from '@/components/ui/button';
import { rpc, type Room, type RoomType, type Package } from '@/lib/data-live';
import { rupiah } from '@/lib/data-contoh';
import { isBookingRescheduleWindowClosed } from '@/lib/booking-reschedule-window';

type Booking = {
  id: string; transaction_number: string; room_id: string; package_id: string | null;
  scheduled_check_in: string | null; price_snapshot: number | null;
};
type Quote = {
  transaction_number: string; check_in: string; check_out: string; old_total: number;
  tariff: number; new_total: number; paid: number; remaining: number; administration_fee: number;
  day_mode: string;
};
function localWib(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? new Date(d.getTime()+7*3600000).toISOString().slice(0,16) : '';
}
const displayWib = (iso: string) => new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta', dateStyle:'medium', timeStyle:'short'
}).format(new Date(iso))+' WIB';

export function BookingRevisionDialog({booking, rooms, roomTypes, packages, guestName, now, canOwnerOverride, onClose, onSaved, extraAction}: {
  booking: Booking; rooms: Room[]; roomTypes: RoomType[]; packages: Package[];
  guestName: string; now: number; canOwnerOverride: boolean; onClose: () => void; onSaved: () => void; extraAction?: ReactNode;
}) {
  const originalLocal = localWib(booking.scheduled_check_in);
  const [time,setTime] = useState(originalLocal);
  const [typeId,setTypeId] = useState(rooms.find(r=>r.id===booking.room_id)?.room_type_id ?? '');
  const [roomId,setRoomId] = useState(booking.room_id);
  const [packageId,setPackageId] = useState(booking.package_id ?? '');
  const [reason,setReason] = useState('');
  const [confirmation,setConfirmation] = useState('');
  const [calculated,setCalculated] = useState<{key:string;quote:Quote}|null>(null);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(false);
  const [busy,setBusy] = useState(false);
  const [retry,setRetry] = useState(0);
  const [pin,setPin] = useState('');
  const windowClosed = isBookingRescheduleWindowClosed(booking.scheduled_check_in,now);
  const changed = roomId!==booking.room_id || packageId!==booking.package_id || time!==originalLocal;
  const valid = Boolean(roomId && packageId && time) && Number.isFinite(Date.parse(time+'+07:00'));
  const requestedTime = time===originalLocal ? booking.scheduled_check_in : valid ? new Date(time+'+07:00').toISOString() : null;
  const past = time!==originalLocal && valid && Date.parse(time+'+07:00')<Math.floor(now/60000)*60000;
  const scheduleChanged = time!==originalLocal || packageId!==booking.package_id;
  const blocked = windowClosed && scheduleChanged && !canOwnerOverride;
  const override = canOwnerOverride && windowClosed && scheduleChanged;
  const key = JSON.stringify([booking.id,roomId,packageId,requestedTime,retry,override]);
  const quote = calculated?.key===key ? calculated.quote : null;
  useEffect(()=>{
    let alive=true;
    setCalculated(null);setError('');setLoading(false);
    if(!valid || !changed || !requestedTime || past || blocked) return;
    setLoading(true);
    const timer=window.setTimeout(async ()=>{
      try {
        const {data,error:rpcError}=await rpc(override?'revise_booking_owner':'revise_booking',{
          _transaction_id:booking.id,_room_id:roomId,_package_id:packageId,
          _scheduled_check_in:requestedTime,
        });
        if(!alive)return;
        if(rpcError) {
          setError(rpcError.message.includes('Could not find the function') ? 'Fitur perubahan Booking belum diaktifkan oleh Owner.' : rpcError.message);
        } else if (data && typeof data.new_total==='number' && typeof data.paid==='number') {
          setCalculated({key,quote:data as Quote});
        } else setError('Rincian tagihan tidak dapat diverifikasi.');
      } catch {
        if(!alive)return;
        // Gangguan koneksi: sistem mencoba menghitung lagi sendiri, tanpa tombol manual.
        if(retry<3) window.setTimeout(()=>{if(alive)setRetry(v=>v+1);},1500);
        else setError('Koneksi sedang bermasalah. Rincian akan dihitung otomatis setelah pilihan diubah.');
      } finally {if(alive)setLoading(false);}
    },250);
    return ()=>{alive=false;window.clearTimeout(timer);};
  },[key,valid,changed,requestedTime,past,blocked,override,retry,booking.id,roomId,packageId]);
  async function save(){
    if(!quote || past || blocked || busy || confirmation!==booking.transaction_number || reason.trim().length<10 || (override&&!/^\d{6}$/.test(pin))) return;
    setBusy(true);setError('');
    try{
      const {data,error:rpcError}=await rpc(override?'revise_booking_owner':'revise_booking',{
        _transaction_id:booking.id,_room_id:roomId,_package_id:packageId,_scheduled_check_in:requestedTime,
        _expected:quote,_confirmation:confirmation,_reason:reason.trim(),...(override?{_pin:pin}:{})
      });
      if(rpcError){setError(rpcError.message);setCalculated(null);return;}
      if(override && data?.ok===false){setPin('');setError(({PIN_INVALID:'PIN Owner salah.',PIN_LOCKED:'PIN terkunci selama 15 menit.',PIN_NOT_SET:'PIN Owner belum dibuat.'} as Record<string,string>)[data.code]??'Verifikasi PIN gagal.');return;}
      setPin('');onSaved();
    } catch {setError('Hasil simpan belum dapat dipastikan. Tutup dan muat ulang daftar sebelum mencoba lagi.');setCalculated(null);}
    finally{setBusy(false);}
  }
  const field='extra-guest-input mt-1 h-11 w-full px-3 normal-case min-w-0';
  return <div className="fixed inset-0 z-[75] grid place-items-center bg-navy-deep/80 p-3 backdrop-blur-sm">
    <div role="dialog" aria-modal="true" aria-label="Ubah Booking" className="extra-guest-reference transfer-room-reference w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl border p-5 shadow-2xl" style={{maxHeight:'92dvh'}}>
      <header><h2 className="extra-guest-heading">Ubah Booking</h2><p className="extra-guest-subtitle">{booking.transaction_number} · {guestName}</p></header>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="extra-guest-field-label">Tanggal & jam Check-in
          <PremiumDateTime type="datetime-local" aria-label="Tanggal & jam Check-in" value={time}
            disabled={busy||(windowClosed&&!canOwnerOverride)} onChange={e=>setTime(e.target.value)} className={field}/>
        </label>
        <label className="extra-guest-field-label">Paket
          <PremiumSelect aria-label="Paket" value={packageId} disabled={busy||(windowClosed&&!canOwnerOverride)} onChange={e=>setPackageId(e.target.value)} className={field}>
            <option value="">Pilih paket</option>
            {packages.filter(p=>p.active||p.id===booking.package_id).map(p=><option key={p.id} value={p.id} disabled={!p.active}>{p.name}</option>)}
          </PremiumSelect>
        </label>
        <label className="extra-guest-field-label">Tipe kamar
          <PremiumSelect aria-label="Tipe kamar" value={typeId} disabled={busy} onChange={e=>{setTypeId(e.target.value);setRoomId('');}} className={field}>
            <option value="">Pilih tipe kamar</option>
            {roomTypes.filter(t=>t.active).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
          </PremiumSelect>
        </label>
        <label className="extra-guest-field-label">Nomor kamar
          <PremiumSelect aria-label="Nomor kamar" value={roomId} disabled={busy||!typeId} onChange={e=>setRoomId(e.target.value)} className={field}>
            <option value="">Pilih kamar</option>
            {rooms.filter(r=>r.room_type_id===typeId&&r.active&&(r.id===booking.room_id||r.status==='ready'))
              .sort((a,b)=>a.room_number.localeCompare(b.room_number,undefined,{numeric:true}))
              .map(r=><option key={r.id} value={r.id}>Kamar {r.room_number}</option>)}
          </PremiumSelect>
        </label>
      </div>
      <section className="extra-guest-summary space-y-2" aria-live="polite">
        <h3 className="extra-guest-payment-title">Ringkasan perubahan</h3>
        {!changed ? <p className="text-sm">Pilih jadwal, paket, atau kamar yang berbeda.</p> :
          past ? <p className="text-sm">Jadwal baru tidak boleh berada di masa lampau.</p> : blocked ? <p className="text-sm">Batas perubahan 2 jam sebelum Check-in awal sudah lewat.</p> :
          loading ? <p className="text-sm">Memeriksa ketersediaan kamar dan tarif resmi…</p> :
          quote ? <>
            <div className="grid gap-2 sm:grid-cols-2 text-sm">
              <div><span className="block text-xs">Jadwal Check-in</span><strong>{displayWib(quote.check_in)}</strong></div>
              <div><span className="block text-xs">Estimasi Check-out</span><strong>{displayWib(quote.check_out)}</strong></div>
            </div>
            <dl className="space-y-1 border-t border-current/10 pt-2 text-sm">
              {([['Tagihan sebelumnya',quote.old_total],['Tarif pilihan baru',quote.tariff],['Biaya pindah kamar',quote.administration_fee],
                ['Tagihan setelah perubahan',quote.new_total],['Pembayaran sudah diterima',quote.paid],['Sisa pembayaran',quote.remaining]] as const).map(([label,amount])=>
                <div key={label} className={'flex items-center justify-between gap-2 '+(label==='Sisa pembayaran'?'border-t border-current/20 pt-2 font-bold text-base':'')}><dt>{label}</dt><dd className="font-semibold tabular-nums">{rupiah(amount)}</dd></div>)}
            </dl>
            {quote.new_total>quote.tariff&&<p className="text-xs">Harga dipertahankan sesuai pembayaran yang sudah diterima. Tidak ada pengembalian dana otomatis.</p>}
          </> : error ? null : <p className="text-sm">Menyiapkan rincian…</p>}
        {error&&!past&&!blocked&&<p className="transfer-room-note" role="alert">{error}</p>}
      </section>
      <label className="extra-guest-field-label">Alasan perubahan
        <textarea value={reason} disabled={busy} rows={2} maxLength={500} onChange={e=>setReason(e.target.value)} placeholder="Alasan perubahan (minimal 10 karakter)" className="extra-guest-input mt-1 w-full p-2 normal-case"/>
      </label>
      <label className="extra-guest-field-label">Konfirmasi nomor transaksi
        <input value={confirmation} disabled={busy} onChange={e=>setConfirmation(e.target.value)} placeholder={booking.transaction_number} autoComplete="off" className={field}/>
      </label>
      {override&&<section className="extra-guest-summary space-y-2"><h3 className="extra-guest-payment-title">Hak Akses Owner</h3><p className="text-sm">Perubahan melewati batas 2 jam. Verifikasi PIN Owner diperlukan.</p><label className="extra-guest-field-label">PIN Owner<input type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} disabled={busy} onChange={e=>setPin(e.target.value.replace(/\D/g,''))} className={field}/></label></section>}
      <p className="transfer-room-note">Pembayaran sebelumnya tetap tercatat. Jika ada selisih, lunasi melalui alur pembayaran Booking yang berlaku.</p>
      {extraAction&&!busy&&<div>{extraAction}</div>}
      {windowClosed&&!canOwnerOverride&&<p className="transfer-room-note flex items-start gap-2 italic"><Info className="mt-0.5 size-4 shrink-0 text-gold-krem" aria-hidden="true"/><span>Perubahan jadwal Booking tidak dapat dilakukan karena telah melewati batas waktu yang ditetapkan. Silakan hubungi Owner untuk tindakan lebih lanjut.</span></p>}
      <div className="extra-guest-footer flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose} className="extra-guest-cancel">Batal</Button>
        <Button type="button" disabled={!quote||past||blocked||busy||loading||reason.trim().length<10||confirmation!==booking.transaction_number||(override&&!/^\d{6}$/.test(pin))} onClick={()=>void save()} className="extra-guest-primary">{busy?'Menyimpan…':'Simpan Perubahan'}</Button>
      </div>
    </div>
  </div>;
}
