import { PopupResultHeader } from '@/components/popup-result-layout';
import { useRef, useState } from 'react';
import type { ConfirmationDocument } from '@/lib/payment-confirmation-actions';
import { SupplementalProofWhatsApp } from './supplemental-proof-whatsapp';
import { createPortal } from 'react-dom';
import '@/components/tambah-tamu-reference.css';
import { CreditCard, FileText, Printer, UserRoundPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RupiahInput } from '@/components/rupiah-input';
import { rpc } from '@/lib/data-live';
import { pos58GdiRoute } from '@/lib/pos58-official-download';
import { rupiah } from '@/lib/data-contoh';
import { usePaymentConfirmation } from '@/lib/use-payment-confirmation';
import { extraGuestPaymentIds, issueExtraGuestReceipts, printExtraGuestReceipts } from '@/lib/extra-guest-receipt';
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
  compactTrigger?: boolean;
};

/**
 * Activated only after the existing Owner/Backend/hostname extraGuest gate.
 * Does not mutate tables directly; every fee and headcount is checked again
 * by the atomic add_extra_guests RPC.
 */
export function TambahTamuAction({
  transactionId, transactionNumber, guestCount, status, archived = false, onSuccess, className, compactTrigger = false,
}: Props) {
  const { posisiKode } = usePeran();
  const digitalProof = usePaymentConfirmation();
  const submitting = useRef(false);
  const printKeys = useRef(new Map<string, string>());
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
  const [paidGuestCount, setPaidGuestCount] = useState(0);
  const [finalGuestCount, setFinalGuestCount] = useState(guestCount);
  const [confirmedCharge, setConfirmedCharge] = useState(0);
  const [newPaymentIds, setNewPaymentIds] = useState<string[]>([]);
  const [receiptStatus, setReceiptStatus] = useState<'idle' | 'issuing' | 'ready' | 'failed' | 'not_required' | 'deferred'>('idle');
  const [receiptError, setReceiptError] = useState('');
  const [actionBusy, setActionBusy] = useState<'' | 'pdf' | 'print'>('');
  const [actionMessage, setActionMessage] = useState('');
  const [saved,setSaved]=useState<ConfirmationDocument|null>(null);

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
    if (busy || actionBusy) return;
    setOpen(false);
    setSuccess('');
    setError('');
    setActionMessage('');
  }
  async function confirm() {
    if (!quote || busy || submitting.current) return;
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
    submitting.current = true;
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
      // The financial RPC committed. Any later receipt/PDF failure MUST NOT
      // retry it or present the operation as a failed payment.
      const paymentIds = extraGuestPaymentIds(data?.payment_ids);
      setNewPaymentIds(paymentIds);
      setPaidGuestCount(quote.ditambahkan);
      setFinalGuestCount(data?.guest_count ?? quote.sesudah);
      setConfirmedCharge(quote.biaya);
      setSuccess(`Berhasil menambah ${quote.ditambahkan} tamu. Pembayaran ${rupiah(quote.biaya)} tercatat.`);
      setReceiptError('');
      setReceiptStatus(quote.biaya > 0 ? 'issuing' : 'not_required');
      if (quote.biaya > 0) {
        try {
          if (paymentIds.length !== parts.length) throw new Error('Referensi pembayaran belum lengkap.');
          if (pos58GdiRoute()) setReceiptStatus('deferred');
          else {
            await issueExtraGuestReceipts(paymentIds);
            setReceiptStatus('ready');
          }
        } catch (receiptFailure) {
          setReceiptStatus('failed');
          setReceiptError(receiptFailure instanceof Error ? receiptFailure.message : 'Struk belum dapat diterbitkan.');
        }
      }
      // Readback errors do not invalidate an already committed payment.
      try { await onSuccess?.(); } catch { /* reopen Detail to refresh */ }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Penambahan tamu gagal diproses.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function toggleMethod(choice: Metode) {
    if (busy) return;
    if (choice === method) {
      if (!secondMethod) return; // At least one method stays selected.
      setMethod(secondMethod);
      setSecondMethod('');
    } else if (choice === secondMethod) {
      setSecondMethod('');
    } else if (!secondMethod) {
      setSecondMethod(choice);
    } else {
      return; // Maximum two methods, matching the Check-in form.
    }
    setSplitAmount('');
    resetRequest();
  }

  async function downloadPdf() {
    if (!success || actionBusy || !digitalProof.pdfAvailable) return;
    setActionBusy('pdf');
    setActionMessage(''); setSaved(null);
    try {
      const { downloadExtraGuestMiniPdf } = await import('@/lib/extra-guest-mini-pdf');
      const doc=await downloadExtraGuestMiniPdf({
        transactionId, transactionNumber, paymentIds: newPaymentIds,
        addedCount: paidGuestCount, currentGuestCount: finalGuestCount,
        chargeTotal: confirmedCharge,
      });
      setSaved(doc);
      setActionMessage('PDF ringkas ukuran A5 berhasil disiapkan. Periksa folder unduhan.');
    } catch (failure) {
      setActionMessage(failure instanceof Error ? failure.message : 'Bukti Digital PDF gagal diunduh.');
    } finally { setActionBusy(''); }
  }

  async function printReceipt() {
    if (!success || actionBusy || confirmedCharge <= 0 || !newPaymentIds.length) return;
    setActionBusy('print');
    setActionMessage('');
    try {
      const route = await printExtraGuestReceipts(newPaymentIds, printKeys.current, {
        addedCount: paidGuestCount,
        currentGuestCount: finalGuestCount,
        chargeTotal: confirmedCharge,
        paymentCount: newPaymentIds.length,
      });
      setReceiptStatus('ready');
      setReceiptError('');
      setActionMessage(route === 'physical' ? 'Paket resmi diserahkan ke Pendamping POS58. Periksa hasil fisik printer.' : route === 'preview' ? 'Paket pratinjau diserahkan. Tidak ada cetak fisik.' : 'Dialog cetak struk resmi dibuka. Periksa hasil fisik printer; sistem tidak bisa memastikan kertas tercetak.');
    } catch (failure) {
      setActionMessage(failure instanceof Error ? failure.message : 'Struk belum dapat disiapkan.');
    } finally { setActionBusy(''); }
  }

  const blockedPayment = !!quote && quote.biaya > 0
    && (!sessionId || needsAssistedContext || sessionLoading || Boolean(sessionError));
  const invalidSplit = !!quote && quote.biaya > 0 && !!secondMethod
    && (secondMethod === method || !Number.isSafeInteger(Number(splitAmount))
      || Number(splitAmount) <= 0 || Number(splitAmount) >= quote.biaya);

  function showAddGuest() {
    setAdded('1'); setMethod('Cash'); setSecondMethod(''); setSplitAmount('');
    resetRequest(); printKeys.current.clear(); setSuccess(''); setReceiptStatus('idle');
    setReceiptError(''); setActionMessage(''); setNewPaymentIds([]); setSaved(null); setOpen(true);
  }

  return <>
    {compactTrigger
      ? <span title={'Tambah Tamu · ' + transactionNumber} className="inline-flex shrink-0">
          <Button type="button" variant="ghost" size="icon"
            aria-label={'Tambah Tamu transaksi ' + transactionNumber}
            className={['db-room-guest-action grid size-7 shrink-0 place-items-center rounded-lg border border-current/40 bg-[var(--pil-tombol,var(--secondary))] text-gold-krem [&_svg]:size-4 transition hover:border-current focus-visible:ring-2 focus-visible:ring-ring', className ?? ''].join(' ')}
            onClick={showAddGuest}>
            <UserRoundPlus className="size-4" />
          </Button>
        </span>
      : <Button type="button" variant="outline" className={className} onClick={showAddGuest}>
          <UserRoundPlus className="size-4" />Tambah Tamu
        </Button>}
    {open && typeof document !== 'undefined' && createPortal(<div className="fixed inset-0 z-[200] grid place-items-center bg-[#0e0d0b]/85 p-3 backdrop-blur-sm">
      <section role="dialog" aria-modal="true" aria-label={success ? 'Tambah Tamu Berhasil' : 'Tambah Tamu'}
        className={success ? "cib-popup" : "extra-guest-reference w-full max-w-md space-y-4 overflow-y-auto rounded-2xl border p-5 shadow-2xl"}
        style={{maxHeight:'90dvh'}}>
        {!success && <header className="flex items-start justify-between gap-3">
          <div>
            <h2 className="extra-guest-heading">{success ? 'Tambah Tamu Berhasil!' : 'Tambah Tamu'}</h2>
            <p className="extra-guest-subtitle">{transactionNumber} · {status === 'booking' ? 'Booking' : 'Sedang Menginap'}</p>
          </div>
          
        </header>}
        {success
          ? <div className="cib-result-body">
              <PopupResultHeader title="Tambah Tamu Berhasil!" subtitle={success} number={transactionNumber}/>
              <dl className="cib-details cib-summary">
                <div><dt>Tamu ditambahkan</dt><dd>{paidGuestCount} orang</dd></div>
                <div><dt>Jumlah tamu sekarang</dt><dd>{finalGuestCount} orang</dd></div>
              </dl>
              <div className="cib-total"><span>Pembayaran tambahan</span><strong>{rupiah(confirmedCharge)}</strong></div>
              {receiptStatus === 'deferred' && <p className="cib-status" role="status">Struk diterbitkan saat tombol Cetak Struk Ringkas ditekan.</p>}
              {receiptStatus === 'issuing' && <p className="cib-status" role="status">Sedang menerbitkan struk resmi…</p>}
              {receiptStatus === 'ready' && <p className="cib-status" role="status">Struk pembayaran resmi telah diterbitkan.</p>}
              {receiptStatus === 'failed' && <p className="cib-status" role="alert">
                Pembayaran sudah tercatat, tetapi struk belum berhasil diterbitkan: {receiptError}
                {' '}Gunakan tombol Cetak Struk untuk mencoba lagi. Jangan ulangi pembayaran.
              </p>}
              {receiptStatus === 'not_required' && <p className="cib-status">Tidak ada biaya tambahan, sehingga tidak ada struk pembayaran baru.</p>}
              {confirmedCharge>0&&<div className="cib-proof-grid">
                <Button type="button" variant="outline" className="cib-print"
                  disabled={Boolean(actionBusy) || busy || confirmedCharge === 0 || !newPaymentIds.length}
                  onClick={() => void printReceipt()}>
                  <Printer className="size-5"/>{actionBusy === 'print' ? 'Menyiapkan…' : 'Cetak Struk Ringkas'}
                </Button>
                <Button type="button" variant="outline" className="cib-digital" disabled={Boolean(actionBusy) || confirmedCharge <= 0 || !newPaymentIds.length || !digitalProof.pdfAvailable} onClick={() => void downloadPdf()}>
                  <FileText className="size-5"/>{actionBusy === 'pdf' ? 'Mengunduh…' : 'Unduh PDF A5'}
                </Button>
              </div>}
              {confirmedCharge>0&&newPaymentIds.length===0&&<p className="cib-status" role="alert">Referensi pembayaran belum tersedia. Periksa Detail Transaksi; jangan ulangi pembayaran.</p>}
              {confirmedCharge>0&&newPaymentIds.length>0&&<SupplementalProofWhatsApp proof={{transactionId,transactionNumber,paymentIds:newPaymentIds,kind:'extra_guest',chargeTotal:confirmedCharge}} saved={saved} disabled={Boolean(actionBusy)||busy}/>}
              {!digitalProof.pdfAvailable && <p className="cib-status">Bukti Digital PDF hanya tersedia bagi operator yang memiliki akses dan bukan Training.</p>}
              {actionMessage && <p role="status" className="cib-status">{actionMessage}</p>}
              <Button type="button" className="cib-digital cib-wide" disabled={busy || Boolean(actionBusy)} onClick={close}>Selesai</Button>
            </div>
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
              <div className="extra-guest-payment-header">
                <CreditCard className="size-5" aria-hidden="true"/>
                <p className="extra-guest-payment-title">Pembayaran</p>
              </div>
              <p className="extra-guest-method-label">METODE PEMBAYARAN (MAKS. 2)</p>
              <div className="extra-guest-methods" role="group" aria-label="Pilih maksimal dua metode pembayaran">
                {(['Cash', 'QRIS', 'Transfer'] as const).map(choice => {
                  const selected = choice === method || choice === secondMethod;
                  return <Button key={choice} type="button" variant="outline" aria-pressed={selected}
                    disabled={busy || (!selected && Boolean(secondMethod))}
                    onClick={() => toggleMethod(choice)}>{choice.toUpperCase()}</Button>;
                })}
              </div>
              {secondMethod && <>
                <p className="extra-guest-note">Pembayaran dibagi antara {method.toUpperCase()} dan {secondMethod.toUpperCase()}.</p>
                <label className="extra-guest-field-label">Nominal {method}
                  <RupiahInput min="1" max={quote.biaya-1} value={splitAmount} disabled={busy}
                    onChange={value=>{setSplitAmount(value);resetRequest();}}
                    className="extra-guest-input mt-1 h-10 px-3 normal-case"/>
                  <span className="extra-guest-note mt-1 block normal-case">
                    Nominal {secondMethod}: {rupiah(Math.max(0,quote.biaya - Number(splitAmount||0)))}
                  </span>
                </label>
              </>}
              {blockedPayment && <p role="alert" className="text-xs font-semibold text-red-700">
                {sessionError || 'Sesi kas operator belum siap. Buka sesi kas di Keuangan sebelum menerima pembayaran.'}
              </p>}
            </div>}
            {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700" role="alert">{error}</p>}
            <div className="extra-guest-footer">
              <Button type="button" variant="outline" className="extra-guest-cancel" disabled={busy} onClick={close}>Batal</Button>
              <Button type="button" className="extra-guest-primary" disabled={!quote || busy || blockedPayment || invalidSplit}
                onClick={()=>void confirm()}>
                {busy ? 'Memproses…' : quote?.biaya ? 'Konfirmasi & Terbitkan Struk' : 'Konfirmasi Tambah Tamu'}
              </Button>
            </div>
          </>}
      </section>
    </div>, document.body)}
  </>;
}
