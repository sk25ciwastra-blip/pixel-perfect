import { useState } from 'react';
import '@/components/tambah-tamu-reference.css';
import { UserRoundPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RupiahInput } from '@/components/rupiah-input';
import { rpc } from '@/lib/data-live';
import { rupiah } from '@/lib/data-contoh';
import { extraGuestAktif } from '@/lib/feature-flags';
import { usePeran } from '@/lib/peran';
import { useSesiKasKonteks } from '@/lib/sesi-kas';
import { BATAS_JUMLAH_TAMU, hitungPenambahanTamu } from '@/lib/penambahan-tamu';

type Metode = 'Cash' | 'QRIS' | 'Transfer';
type Props = {
  transactionId: string;
  transactionNumber: string;
  guestCount: number;
  status: string;
  archived?: boolean;
  onSuccess?: () => void | Promise<void>;
  className?: string;
};

/**
 * Activated only after the existing Owner/Backend/hostname extraGuest gate.
 * Does not mutate tables directly; every fee and headcount is checked again
 * by the atomic add_extra_guests RPC.
 */
export function TambahTamuAction({
  transactionId, transactionNumber, guestCount, status, archived = false, onSuccess, className,
}: Props) {
  const { posisiKode } = usePeran();
  const { sessionId, needsAssistedContext, isTraining, loading: sessionLoading, error: sessionError } = useSesiKasKonteks();
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState('1');
  const [method, setMethod] = useState<Metode>('Cash');
  const [secondMethod, setSecondMethod] = useState<Metode | ''>('');
  const [splitAmount, setSplitAmount] = useState('');
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [paymentKeys, setPaymentKeys] = useState(() => [crypto.randomUUID(), crypto.randomUUID()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const gate = typeof window !== 'undefined' && extraGuestAktif(window.location.hostname);
  const permitted = ['owner', 'receptionist', 'supervisor'].includes(posisiKode ?? '')
    && !isTraining && (status === 'booking' || status === 'check_in')
    && !archived && Number.isSafeInteger(guestCount) && guestCount >= 1
    && guestCount < BATAS_JUMLAH_TAMU;
  const quote = (() => {
    try { return hitungPenambahanTamu(guestCount, Number(added)); } catch { return null; }
  })();

  // After the server commits an addition up to 20 guests, preserve the success
  // dialog even though the add button should disappear for further additions.
  if (!gate || (!permitted && !open)) return null;

  function resetRequest() {
    setRequestKey(crypto.randomUUID());
    setPaymentKeys([crypto.randomUUID(), crypto.randomUUID()]);
    setError('');
  }
  function close() {
    if (busy) return;
    setOpen(false);
    setSuccess('');
    setError('');
  }
  async function confirm() {
    if (!quote || busy) return;
    if (quote.biaya > 0 && (!sessionId || needsAssistedContext || sessionLoading || sessionError)) {
      setError(sessionError || 'Buka atau pilih sesi kas aktif sebelum menerima biaya tambahan.');
      return;
    }
    const parts = quote.biaya === 0 ? [] : secondMethod
      ? [
          {method, amount: Number(splitAmount), idempotency_key: paymentKeys[0]},
          {method: secondMethod, amount: quote.biaya - Number(splitAmount), idempotency_key: paymentKeys[1]},
        ]
      : [{method, amount: quote.biaya, idempotency_key: paymentKeys[0]}];
    if (parts.some(p => !Number.isSafeInteger(p.amount) || p.amount <= 0)
      || (secondMethod && secondMethod === method)) {
      setError('Pembagian pembayaran tidak valid. Gunakan nominal positif dan metode berbeda.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data, error: failure } = await rpc('add_extra_guests', {
        _transaction_id: transactionId,
        _expected_guest_count: guestCount,
        _add_count: quote.ditambahkan,
        _expected_amount: quote.biaya,
        _payments: parts,
        _session_id: quote.biaya ? sessionId : null,
        _idempotency_key: requestKey,
      });
      if (failure) {
        setError(failure.message);
        return;
      }
      setSuccess(
        `Berhasil menambah ${quote.ditambahkan} tamu pada ${transactionNumber}. ` +
        `Jumlah sekarang ${data?.guest_count ?? quote.sesudah} orang. ` +
        `Pembayaran ${rupiah(quote.biaya)} telah dicatat.`,
      );
      // RPC already committed: a readback failure must never cause a repeat payment.
      try { await onSuccess?.(); } catch { /* safe to refresh by reopening detail */ }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Penambahan tamu gagal diproses.');
    } finally {
      setBusy(false);
    }
  }

  const blockedPayment = !!quote && quote.biaya > 0
    && (!sessionId || needsAssistedContext || sessionLoading || Boolean(sessionError));
  const invalidSplit = !!quote && quote.biaya > 0 && !!secondMethod
    && (secondMethod === method || !Number.isSafeInteger(Number(splitAmount))
      || Number(splitAmount) <= 0 || Number(splitAmount) >= quote.biaya);

  return <>
    <Button type="button" variant="outline" className={className} onClick={() => {
      setAdded('1'); setMethod('Cash'); setSecondMethod(''); setSplitAmount('');
      resetRequest(); setSuccess(''); setOpen(true);
    }}>
      <UserRoundPlus className="size-4" />Tambah Tamu
    </Button>
    {open && <div className="fixed inset-0 z-[200] grid place-items-center bg-[#0e0d0b]/85 p-3 backdrop-blur-sm">
      <section role="dialog" aria-modal="true" aria-label="Tambah Tamu"
        className="extra-guest-reference w-full max-w-md space-y-4 overflow-y-auto rounded-2xl border p-5 shadow-2xl"
        style={{maxHeight:'90dvh'}}>
        <header className="flex items-start justify-between gap-3">
          <div>
            <h2 className="extra-guest-heading">Tambah Tamu</h2>
            <p className="extra-guest-subtitle">{transactionNumber} · {status === 'booking' ? 'Booking' : 'Sedang Menginap'}</p>
          </div>
          <Button type="button" variant="outline" size="icon" className="extra-guest-close" aria-label="Tutup" onClick={close} disabled={busy}>
            <X className="size-4"/>
          </Button>
        </header>
        {success
          ? <>
              <div className="rounded-xl border border-green-300 bg-green-50 p-4 text-sm font-semibold text-green-800" role="status">{success}</div>
              <Button type="button" className="extra-guest-primary w-full" onClick={close}>Selesai</Button>
            </>
          : <>
            <label className="extra-guest-field-label">
              Jumlah tamu yang ditambahkan
              <input type="number" min={1} max={BATAS_JUMLAH_TAMU - guestCount} step={1}
                inputMode="numeric" className="extra-guest-input mt-1 h-11 px-3 normal-case"
                value={added} disabled={busy}
                onChange={e=>{setAdded(e.target.value);resetRequest();setSplitAmount('');}}/>
            </label>
            <dl className="extra-guest-summary space-y-2 rounded-xl border p-3">
              <div className="flex justify-between"><dt>Jumlah tamu saat ini</dt><dd className="font-bold">{guestCount} orang</dd></div>
              <div className="flex justify-between"><dt>Setelah ditambahkan</dt><dd className="font-bold">{quote ? quote.sesudah+' orang' : '—'}</dd></div>
              <div className="flex justify-between"><dt>Tarif per tamu tambahan (di atas 2 orang)</dt><dd className="font-bold">Rp50.000</dd></div>
              <div className="extra-guest-total flex justify-between gap-2 border-t px-2 py-2">
                <dt className="font-bold">Total biaya tambahan</dt>
                <dd>{quote ? rupiah(quote.biaya) : '—'}</dd>
              </div>
              <p className="extra-guest-note">Yang dikenakan hanya tamu berbayar yang baru ditambahkan, bukan mengulang biaya tamu sebelumnya.</p>
            </dl>
            {quote && quote.biaya > 0 && <div className="extra-guest-payment space-y-3 rounded-xl border p-3">
              <p className="extra-guest-payment-title">Metode Pembayaran</p>
              <label className="extra-guest-field-label">Metode utama
                <select value={method} disabled={busy} className="extra-guest-input mt-1 h-10 px-3 normal-case"
                  onChange={e=>{setMethod(e.target.value as Metode);setSecondMethod('');setSplitAmount('');resetRequest();}}>
                  {(['Cash','QRIS','Transfer'] as const).map(m=><option value={m} key={m}>{m}</option>)}
                </select>
              </label>
              <label className="extra-guest-field-label">Metode kedua (opsional)
                <select value={secondMethod} disabled={busy} className="extra-guest-input mt-1 h-10 px-3 normal-case"
                  onChange={e=>{setSecondMethod(e.target.value as Metode | '');setSplitAmount('');resetRequest();}}>
                  <option value="">Satu metode saja</option>
                  {(['Cash','QRIS','Transfer'] as const).filter(m=>m!==method).map(m=><option key={m} value={m}>{m}</option>)}
                </select>
              </label>
              {secondMethod && <label className="extra-guest-field-label">Nominal {method}
                <RupiahInput min="1" max={quote.biaya-1} value={splitAmount} disabled={busy}
                  onChange={value=>{setSplitAmount(value);resetRequest();}}
                  className="extra-guest-input mt-1 h-10 px-3 normal-case"/>
                <span className="extra-guest-note mt-1 block normal-case">
                  Nominal {secondMethod}: {rupiah(Math.max(0,quote.biaya - Number(splitAmount||0)))}
                </span>
              </label>}
              {blockedPayment && <p role="alert" className="text-xs font-semibold text-red-700">
                {sessionError || 'Sesi kas operator belum siap. Buka sesi kas di Keuangan sebelum menerima pembayaran.'}
              </p>}
            </div>}
            {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700" role="alert">{error}</p>}
            <div className="extra-guest-footer">
              <Button type="button" variant="outline" className="extra-guest-cancel" disabled={busy} onClick={close}>Batal</Button>
              <Button type="button" className="extra-guest-primary" disabled={!quote || busy || blockedPayment || invalidSplit}
                onClick={()=>void confirm()}>
                {busy ? 'Memproses…' : quote?.biaya ? 'Konfirmasi & Catat Pembayaran' : 'Konfirmasi Tambah Tamu'}
              </Button>
            </div>
          </>}
      </section>
    </div>}
  </>;
}
