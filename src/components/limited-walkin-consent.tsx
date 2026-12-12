import {useState} from 'react';
import {AlertTriangle} from 'lucide-react';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';

export type LimitedWalkInQuote = {
  roomId:string; roomLabel:string; packageId:string; packageLabel:string;
  limitingBookingId:string; startMs:number; normalEndMs:number; endMs:number;
  totalPrice:number; quoteId:string;
};
export function durationLabel(ms:number) {
  const total=Math.max(0,Math.floor(ms/1000));
  const hours=Math.floor(total/3600),minutes=Math.floor(total%3600/60),seconds=total%60;
  return [hours&&hours+' jam',minutes&&minutes+' menit',seconds&&seconds+' detik'].filter(Boolean).join(' ')||'0 detik';
}
export function validLimitedQuote(q:LimitedWalkInQuote) {
  return !!(q.quoteId&&q.roomId&&q.packageId&&q.limitingBookingId)
    && [q.startMs,q.normalEndMs,q.endMs,q.totalPrice].every(Number.isFinite)
    && q.endMs>q.startMs && q.normalEndMs>q.endMs && q.totalPrice>0;
}
const wib=(ms:number)=>new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(ms)+' WIB';
const rupiah=(n:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
/** Review component only. Parent must get a server quote and commit via a
 * consent-bound atomic RPC. Never call old create_reservation with a cap.
 * Remount/reset consent when any quote field changes. */
export function LimitedWalkInConsent({quote,onCancel,onConfirm,busy=false,error='',canCancel=true,onReconcile,recoveryError=''}:{
  quote:LimitedWalkInQuote;onCancel:()=>void;onConfirm:(quote:LimitedWalkInQuote)=>void;busy?:boolean;error?:string;canCancel?:boolean;onReconcile?:(()=>void)|undefined;recoveryError?:string
}){
  const key=JSON.stringify(quote);
  const [accepted,setAccepted]=useState('');
  const valid=validLimitedQuote(quote);
  const confirmed=valid&&accepted===key;
  return <Dialog open onOpenChange={open=>{if(!open&&!busy&&canCancel)onCancel();}}>
    <DialogContent hideCloseButton className="max-w-md w-[calc(100%_-_2rem)] max-h-[calc(100dvh_-_2rem)] overflow-y-auto rounded-xl p-4 sm:p-6">
      <DialogHeader className="items-center text-center">
        <AlertTriangle className="size-9 text-gold" aria-hidden="true"/>
        <DialogTitle>Penyesuaian Durasi Menginap</DialogTitle>
        <DialogDescription>{quote.roomLabel} · {quote.packageLabel}</DialogDescription>
      </DialogHeader>
      {valid?<><p className="text-sm">Kamar memiliki Booking berikutnya. Batas Check-out mengikuti jadwal Booking tersebut.</p>
      <dl className="grid gap-2 rounded-xl border border-gold/30 p-3 text-sm">
        {[
          ['Check-in (perkiraan)',wib(quote.startMs)],
          ['Check-out normal',wib(quote.normalEndMs)],
          ['Batas Check-out disesuaikan',wib(quote.endMs)],
          ['Durasi tersedia (perkiraan)',durationLabel(quote.endMs-quote.startMs)],
          ['Total pembayaran',rupiah(quote.totalPrice)],
        ].map(([label,value])=><div key={label} className="flex flex-wrap justify-between gap-x-2 gap-y-1"><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold break-words">{value}</dd></div>)}
      </dl>
      <p className="text-xs italic text-muted-foreground">Harga paket tetap. Durasi berkurang seiring waktu; informasikan batas Check-out kepada tamu. Server memeriksa ulang sebelum menyimpan.</p>
      <label className="flex items-start gap-3 rounded-lg border border-gold/20 p-3 text-sm">
        <input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setAccepted(e.target.checked?key:'')} className="mt-1 size-4 shrink-0"/>
        <span>Tamu telah mengetahui harga, durasi dan batas Check-out serta menyetujui penyesuaian.</span>
      </label></>:<p role="alert" className="text-sm text-destructive">Penawaran durasi tidak valid. Pilih ulang kamar atau paket.</p>}
      {!canCancel&&<p role="alert" className="text-xs text-destructive">Hasil transaksi belum pasti. Ulangi permintaan yang sama; jangan buat transaksi baru.</p>}
      {onReconcile&&!canCancel&&<Button type="button" variant="outline" disabled={busy} onClick={onReconcile}>Periksa Hasil Transaksi</Button>}
      {recoveryError&&<p role="alert" className="text-sm text-destructive">{recoveryError}</p>}
      {error&&<p role="alert" className="text-sm text-destructive break-words">{error}</p>}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button type="button" variant="outline" disabled={busy||!canCancel} onClick={onCancel} className="min-h-11 whitespace-normal">Pilih Kamar Lain</Button>
        <Button type="button" disabled={!confirmed||busy} onClick={()=>{if(confirmed&&!busy)onConfirm(quote)}} className="min-h-11 whitespace-normal">{busy?'Memverifikasi…':'Konfirmasi'}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
