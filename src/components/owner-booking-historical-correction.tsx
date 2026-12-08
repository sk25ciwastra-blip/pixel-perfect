import { useEffect, useRef, useState } from 'react';
import { ClipboardCheck, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { rpc } from '@/lib/data-live';
import { usePeran } from '@/lib/peran';

type BookingReview = {
  id: string;
  transaction_number: string;
  status: string;
  created_at: string;
  scheduled_check_in: string | null;
  scheduled_check_out: string | null;
};

function timeWib(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value)) + ' WIB';
}

/** datetime-local is explicitly WIB, never the browser's timezone. */
export function parseOwnerActualWib(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const d = new Date(value + ':00+07:00');
  if (!Number.isFinite(d.getTime())) return null;
  const parsed = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(d).replace(' ', 'T');
  return parsed === value ? d.toISOString() : null;
}

/** No auto-filled times: historical checkout requires actual documentary evidence. */
export function OwnerBookingHistoricalCorrection({ transactionId, onClose, onCompleted }: {
  transactionId: string;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const { posisiKode } = usePeran();
  const owner = posisiKode === 'owner';
  const [review, setReview] = useState<BookingReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');
  const [actualCheckIn, setActualCheckIn] = useState('');
  const [actualCheckOut, setActualCheckOut] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState('');
  const requestKey = useRef(crypto.randomUUID());

  useEffect(() => {
    let live = true;
    if (!owner) { setLoading(false); setError('Hanya Owner yang dapat menyelesaikan Booking historis.'); return; }
    setLoading(true);
    void supabase.from('transactions')
      .select('id,transaction_number,status,created_at,scheduled_check_in,scheduled_check_out')
      .eq('id', transactionId).single().then(({ data, error: failure }) => {
        if (!live) return;
        if (failure || !data) setError(failure?.message ?? 'Transaksi tidak ditemukan.');
        else setReview(data);
      }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [owner, transactionId]);

  function changed() {
    setError('');
    requestKey.current = crypto.randomUUID();
  }

  const startIso = parseOwnerActualWib(actualCheckIn);
  const endIso = parseOwnerActualWib(actualCheckOut);
  const scheduleEnded = review?.scheduled_check_out &&
    Number.isFinite(Date.parse(review.scheduled_check_out)) &&
    Date.parse(review.scheduled_check_out) <= Date.now();
  const complete = owner && review?.status === 'booking' && scheduleEnded &&
    Boolean(startIso && endIso) && Date.parse(startIso ?? '') < Date.parse(endIso ?? '') &&
    Date.parse(endIso ?? '') <= Date.now() &&
    confirmation === review.transaction_number && reason.trim().length >= 20 &&
    reason.trim().length <= 500 && evidence.trim().length >= 20 &&
    evidence.trim().length <= 500 && verified;

  async function confirmCorrection() {
    if (!complete || busy || done || !review || !startIso || !endIso) return;
    setBusy(true); setError('');
    try {
      // Server rechecks Owner role, exact payment/refund/charge settlement,
      // physical room interval conflicts and already-processed status under locks.
      const { data, error: failure } = await rpc('reconcile_finished_booking_owner', {
        _transaction_id: review.id,
        _confirmation: confirmation,
        _actual_check_in: startIso,
        _actual_check_out: endIso,
        _reason: reason.trim(),
        _evidence: evidence.trim(),
        _request_key: requestKey.current,
      });
      if (failure) throw new Error(failure.message);
      if (!data || data.status !== 'check_out' ||
        data.transaction_number !== review.transaction_number) {
        throw new Error('Respons koreksi tidak dapat diverifikasi. Jangan mengulang sebelum memeriksa riwayat.');
      }
      setDone(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Koreksi belum dapat dipastikan.';
      setError(/function .*reconcile_finished_booking_owner.*(does not exist|schema cache)/i.test(message)
        ? 'Fitur koreksi historis belum diaktifkan pada database LIVE. Jangan ulangi Check-in.'
        : message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="fixed inset-0 z-[115] grid place-items-center overflow-y-auto bg-navy-deep/85 p-3 backdrop-blur-sm">
    <section role="dialog" aria-modal="true" aria-label="Rekonsiliasi Booking historis khusus Owner"
      className="my-auto w-full max-w-lg max-h-[94dvh] overflow-y-auto rounded-2xl border border-gold/35 bg-background p-5 shadow-2xl">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gold"><ShieldCheck className="size-4" />Khusus Owner</p>
          <h2 className="mt-1 font-serif text-xl font-bold">Selesaikan Booking Historis</h2>
          <p className="mt-1 text-sm text-muted-foreground">{review?.transaction_number ?? 'Memverifikasi transaksi…'}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" disabled={busy} onClick={onClose} aria-label="Tutup rekonsiliasi">
          <X className="size-4"/>
        </Button>
      </header>
      {loading && <p role="status" className="text-sm">Memeriksa status Booking resmi…</p>}
      {!loading && !owner && <p role="alert" className="text-sm text-destructive">Akses hanya untuk Owner.</p>}
      {done ? <div role="status" className="space-y-3 rounded-xl border border-green-600/35 bg-green-600/10 p-4 text-sm">
        <p className="flex items-center gap-2 font-bold"><ClipboardCheck className="size-5"/>Rekonsiliasi berhasil — SELESAI</p>
        <p>Status transaksi telah menjadi CHECK-OUT berdasarkan waktu aktual yang telah diverifikasi. Pembayaran, sesi kas, struk, dan kondisi kamar tidak diubah. Riwayat audit tersimpan.</p>
        <Button className="w-full" type="button" onClick={onCompleted}>Tutup dan perbarui Status Kamar</Button>
      </div> : review && <>
        <div className="mb-4 space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
          <p className="font-bold">Bukan Check-in ulang atau pembatalan.</p>
          <p>Gunakan hanya jika tamu benar-benar pernah menginap dan sudah meninggalkan kamar, dengan bukti yang dapat ditelusuri. Nominal transaksi dan laporan kas tetap sama.</p>
          <p>Jadwal Booking: {timeWib(review.scheduled_check_in)} – {timeWib(review.scheduled_check_out)}</p>
          <p>Status tersimpan: <strong>{review.status.toUpperCase()}</strong></p>
        </div>
        {review.status !== 'booking' || !scheduleEnded ? <p role="alert" className="rounded-lg border border-red-500/35 p-3 text-sm text-destructive">
          {review.status !== 'booking'
            ? 'Status transaksi bukan Booking. Jika sudah Check-out, tidak perlu koreksi.'
            : 'Hanya Booking yang sudah melewati jadwal Check-out dapat direkonsiliasi.'}
        </p> : <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-semibold">Check-in aktual (WIB)
              <input type="datetime-local" value={actualCheckIn} disabled={busy}
                onChange={event => {setActualCheckIn(event.target.value);changed();}}
                className="mt-1 h-11 w-full rounded-lg border border-gold/25 bg-background px-2 text-sm"/>
            </label>
            <label className="text-sm font-semibold">Check-out aktual (WIB)
              <input type="datetime-local" value={actualCheckOut} disabled={busy}
                onChange={event => {setActualCheckOut(event.target.value);changed();}}
                className="mt-1 h-11 w-full rounded-lg border border-gold/25 bg-background px-2 text-sm"/>
            </label>
          </div>
          <p className="mb-3 mt-1 text-xs text-muted-foreground">Isi jam berdasarkan catatan Receptionist, bukti tamu, atau catatan operasional. Jangan menggunakan waktu sekarang sebagai pengganti fakta.</p>
          <label className="block text-sm font-semibold">Alasan koreksi (20–500 karakter)
            <textarea rows={2} maxLength={500} value={reason} disabled={busy}
              placeholder="Contoh: Tamu sudah Check-out tetapi petugas tidak menyelesaikan transaksi di aplikasi…"
              onChange={event => {setReason(event.target.value);changed();}}
              className="mt-1 w-full rounded-lg border border-gold/25 bg-background p-3 text-sm"/>
          </label>
          <label className="mt-3 block text-sm font-semibold">Referensi bukti (20–500 karakter)
            <textarea rows={2} maxLength={500} value={evidence} disabled={busy}
              placeholder="Contoh: Buku register Receptionist, nomor struk resmi, atau catatan operasional yang diverifikasi…"
              onChange={event => {setEvidence(event.target.value);changed();}}
              className="mt-1 w-full rounded-lg border border-gold/25 bg-background p-3 text-sm"/>
          </label>
          <label className="mt-3 block text-sm font-semibold">Ketik ulang nomor transaksi
            <input value={confirmation} disabled={busy} autoComplete="off" spellCheck={false}
              placeholder={review.transaction_number} onChange={event => {setConfirmation(event.target.value);changed();}}
              className="mt-1 h-11 w-full rounded-lg border border-gold/25 bg-background px-3 font-mono text-sm"/>
          </label>
          <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={verified} disabled={busy}
              onChange={event => {setVerified(event.target.checked);changed();}}/>
            <span>Saya sebagai Owner memastikan waktu aktual dan referensi bukti sudah diperiksa; tamu benar-benar telah Check-out.</span>
          </label>
          <Button type="button" className="mt-4 h-12 w-full" disabled={!complete || busy}
            onClick={() => void confirmCorrection()}>
            {busy ? 'Memverifikasi dan menyimpan…' : 'Konfirmasi & Tandai SELESAI'}
          </Button>
        </>}
      </>}
      {error && <p role="alert" className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-destructive">{error}</p>}
      {!done && <Button type="button" variant="outline" className="mt-3 w-full" disabled={busy} onClick={onClose}>Kembali tanpa perubahan</Button>}
    </section>
  </div>;
}
