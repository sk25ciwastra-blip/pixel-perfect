import { newYearExtendAllowed } from '@/lib/year-end-pricing';
import { PremiumSelect } from '@/components/premium-select';
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ClockAlert, CreditCard, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RupiahInput } from '@/components/rupiah-input';
import { rpc } from '@/lib/data-live';
import { rupiah } from '@/lib/data-contoh';
import { checkoutTimeWindow } from '@/lib/checkout-time-policy';
import { pos58GdiRoute } from '@/lib/pos58-official-download';
import { stayTimePaymentIds } from '@/lib/stay-time-receipt';
import logoPopup from '@/assets/logo-popup-wordmark.png.asset.json';
import '@/components/checkout-premium-popup.css';

type Method = 'Cash' | 'QRIS' | 'Transfer';
export type StayTimeKind = 'overtime' | 'extend';
type Quote = {
  action: StayTimeKind;
  charge: number;
  current_deadline: string;
  new_deadline: string;
  hours_billed: number;
};
type ActionResult = {
  action_id: string;
  charge: number;
  new_deadline: string;
  payment_ids: string[];
  replayed: boolean;
  hours_billed?: number;
};
export type StayTimeActionResult = {
  kind: StayTimeKind;
  charge: number;
  newDeadline: string;
  previousDeadline?: string | undefined;
  billedHours?: number | undefined;
  extendPackage?: string | undefined;
  receiptWarning: string;
  paymentIds: string[];
};
type Props = {
  transactionId: string;
  transactionNumber: string;
  guestName: string;
  endsAt: string | null;
  mode: StayTimeKind;
  packages: Array<{ id: string; name: string; duration_minutes: number; active: boolean; time_mode: string | null }>;
  sessionId: string | null;
  sessionLoading: boolean;
  sessionError: string;
  onClose: () => void;
  onSuccess: (result: StayTimeActionResult) => void;
};

function waktu(value: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short',
    year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(d) + ' WIB';
}

/** Atomic server action; never INSERT into payments from a browser.
 * Any uncertain response retains idempotency keys for safe retries. */
export function CheckoutTimeResolution({
  transactionId, transactionNumber, guestName, endsAt, mode, packages,
  sessionId, sessionLoading, sessionError, onClose, onSuccess,
}: Props) {
  const [packageId, setPackageId] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [first, setFirst] = useState<Method>('Cash');
  const [second, setSecond] = useState<Method | ''>('');
  const [split, setSplit] = useState('');
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [paymentKeys, setPaymentKeys] = useState(() => [crypto.randomUUID(), crypto.randomUUID()]);
  const submitted = useRef(false);
  const available = packages.filter(p => p.active
    && p.duration_minutes > 0
    && ['duration','duration_midnight_cap'].includes(p.time_mode ?? '') && newYearExtendAllowed(p.duration_minutes,endsAt));

  function resetRequest() {
    setRequestKey(crypto.randomUUID());
    setPaymentKeys([crypto.randomUUID(), crypto.randomUUID()]);
  }

  useEffect(() => {
    if (mode === 'extend' && !packageId) { setQuote(null); return; }
    let active = true;
    async function loadQuote() {
      setLoading(true);
      setQuote(null);
      setError('');
      const result = await rpc('quote_stay_time_action', {
        _transaction_id: transactionId, _action: mode,
        _package_id: mode === 'extend' ? packageId : null,
      });
      if (!active) return;
      setLoading(false);
      if (result.error) { setError(result.error.message); return; }
      const raw = result.data as Quote | null;
      if (!raw || !Number.isSafeInteger(Number(raw.charge))
        || Number(raw.charge) < 0 || typeof raw.new_deadline !== 'string') {
        setError('Rincian resmi tindakan waktu belum tersedia.'); return;
      }
      setQuote({ ...raw, charge: Number(raw.charge) });
    }
    void loadQuote();
    return () => { active = false; };
  }, [mode, transactionId, packageId]);

  function select(method: Method) {
    if (busy) return;
    if (first === method) {
      if (!second) return;
      setFirst(second); setSecond('');
    } else if (second === method) setSecond('');
    else if (!second) setSecond(method);
    else return;
    setSplit('');
    resetRequest();
  }

  const splitAmount = Number(split || 0);
  const invalidSplit = Boolean(second)
    && (!quote || !Number.isSafeInteger(splitAmount)
      || splitAmount <= 0 || splitAmount >= quote.charge);
  const invalidSession = !sessionId || sessionLoading || Boolean(sessionError);
  const overdue = checkoutTimeWindow(endsAt, Date.now()).overdue;

  async function confirm() {
    if (busy || submitted.current || !quote || loading || invalidSession || invalidSplit || !overdue) return;
    if (quote.charge === 0 && mode === 'overtime') {
      onSuccess({ kind: 'overtime', charge: 0, newDeadline: quote.new_deadline, receiptWarning: '', paymentIds: [] });
      return;
    }
    if (quote.charge <= 0) return;
    const components = second
      ? [{ method: first, amount: splitAmount, idempotency_key: paymentKeys[0] },
         { method: second, amount: quote.charge-splitAmount, idempotency_key: paymentKeys[1] }]
      : [{ method: first, amount: quote.charge, idempotency_key: paymentKeys[0] }];
    if (components.some(p => !Number.isSafeInteger(p.amount) || p.amount <= 0)) {
      setError('Pembagian pembayaran tidak valid.'); return;
    }
    submitted.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await rpc('resolve_stay_time_action', {
        _transaction_id: transactionId,
        _action: mode,
        _package_id: mode === 'extend' ? packageId : null,
        _expected_charge: quote.charge,
        _payments: components,
        _session_id: sessionId,
        _request_idempotency_key: requestKey,
      });
      if (result.error) { setError(result.error.message); return; }
      const saved = result.data as ActionResult | null;
      const settledIds = stayTimePaymentIds(saved?.payment_ids);
      if (!saved || !saved.action_id || settledIds.length !== components.length ||
        !Number.isSafeInteger(Number(saved.charge)) || Number(saved.charge) !== quote.charge) {
        setError('Pembayaran berhasil dikirim tetapi hasil belum lengkap. Periksa Detail Transaksi, jangan bayar ulang.');
        return;
      }
      // The financial action is committed: optional receipt issuance cannot
      // re-run or invalidate the recorded payment.
      let receiptWarning = '';
      try {
        if (!pos58GdiRoute()) for (const paymentId of settledIds) {
          const issued = await rpc('issue_payment_receipt', { _payment_id: paymentId });
          if (issued.error) throw issued.error;
        }
      } catch (cause) {
        receiptWarning = cause instanceof Error ? cause.message : 'Penerbitan struk belum selesai.';
      }
      // A matching fresh server quote can supply presentation-only details.
      // A replay returns the committed IDs/deadline but not its original quote.
      const quoteMatches = !saved.replayed && Number.isFinite(Date.parse(quote.current_deadline)) &&
        Date.parse(saved.new_deadline) === Date.parse(quote.new_deadline);
      const billedHours = Number(saved.hours_billed);
      const extendPackage = mode === 'extend' && quoteMatches ? available.find(p => p.id === packageId)?.name : undefined;
      onSuccess({
        kind: mode, charge: Number(saved.charge),
        previousDeadline: quoteMatches ? quote.current_deadline : undefined,
        billedHours: mode === 'overtime' && Number.isSafeInteger(billedHours) && billedHours > 0 ? billedHours : undefined,
        extendPackage,
        newDeadline: saved.new_deadline, receiptWarning, paymentIds: settledIds,
      });
    } catch (cause) {
      setError('Hasil pembayaran belum bisa dipastikan: '
        + (cause instanceof Error ? cause.message : 'periksa Detail Transaksi sebelum mencoba lagi.'));
    } finally {
      submitted.current = false;
      setBusy(false);
    }
  }

  return <div className="cib-overlay">
    <section role="dialog" aria-modal="true"
      aria-label={mode === 'overtime' ? 'Penanganan Overtime' : 'Penanganan Extend'}
      className="cib-popup co-popup co-time-payment">
      
      <div className="cib-logo">
        <img src={logoPopup.url} alt="Baturaden 25 Homestay"/>
        <div className="cib-manajemen" aria-hidden="true"><span/><b>MANAGEMENT</b><span/></div>
      </div>
      <div className="co-emblem" aria-hidden="true">
        {mode === 'overtime' ? <ClockAlert/> : <CalendarDays/>}
      </div>
      <p className="co-eyebrow">TINDAKAN WAKTU MENGINAP</p>
      <h2>{mode === 'overtime' ? 'Pembayaran Overtime' : 'Perpanjangan Menginap'}</h2>
      <p className="cib-subtitle">{guestName} · {transactionNumber}</p>
      <dl className="cib-details">
        <div className="cib-row"><CalendarDays/><dt>Batas sebelumnya</dt><span>:</span><dd>{waktu(endsAt)}</dd></div>
        {mode === 'extend' && quote && <div className="cib-row"><CalendarDays/><dt>Batas baru</dt><span>:</span><dd>{waktu(quote.new_deadline)}</dd></div>}
      </dl>
      {mode === 'extend' && <label className="co-time-field">
        PILIH PAKET TAMBAHAN
        <PremiumSelect aria-label="Paket tambahan" className="co-time-control" value={packageId} disabled={busy} onChange={e => {
          setPackageId(e.target.value); setSplit(''); resetRequest();
        }}>
          <option value="">Pilih durasi Extend</option>
          {available.map(p => <option key={p.id} value={p.id}>{p.name} · {p.duration_minutes} menit</option>)}
        </PremiumSelect>
      </label>}
      {mode === 'overtime' && <p className="co-time-info">
        Overtime dikenakan {quote && quote.hours_billed > 0 ? rupiah(quote.charge / quote.hours_billed)+' ' : ''}per jam berjalan setelah toleransi 15 menit.
        Server menghitung selisih yang belum dibayar.
      </p>}
      {loading && <p className="co-time-info" role="status">Memeriksa tarif resmi…</p>}
      {quote && <div className="co-time-amount">
        <span>{mode === 'overtime' ? 'Biaya Overtime belum dibayar' : 'Biaya paket tambahan'}</span>
        <strong>{rupiah(quote.charge)}</strong>
      </div>}
      {quote && quote.charge > 0 && <>
        <p className="co-time-label"><CreditCard className="size-4"/> METODE PEMBAYARAN (MAKS. 2)</p>
        <div className="co-time-methods" role="group" aria-label="Metode pembayaran">
          {(['Cash','QRIS','Transfer'] as const).map(method =>
            <Button key={method} type="button" variant="outline" disabled={busy || (!!second && first!==method && second!==method)}
              aria-pressed={first===method || second===method} onClick={() => select(method)}>
              {method.toUpperCase()}
            </Button>)}
        </div>
        {second && <label className="co-time-field">NOMINAL {first.toUpperCase()}
          <RupiahInput min="1" max={quote.charge-1} value={split} disabled={busy}
            className="co-time-control" onChange={v => { setSplit(v); resetRequest(); }}/>
          <small>Nominal {second}: {rupiah(Math.max(0,quote.charge-splitAmount))}</small>
        </label>}
      </>}
      {invalidSession && <p className="co-error" role="alert">
        {sessionError || 'Sesi kas aktif diperlukan sebelum menerima pembayaran.'}
      </p>}
      {error && <p className="co-error" role="alert">{error}</p>}
      <p className="co-time-footnote"><FileText className="size-4"/>
        Pembayaran baru dicatat terpisah dan tidak mengulang harga kamar sebelumnya.
      </p>
      <div className="co-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Kembali</Button>
        <Button type="button" disabled={busy || loading || !quote || invalidSplit || (quote.charge > 0 && invalidSession)}
          onClick={() => void confirm()}>
          {busy ? 'Memproses…' : quote?.charge === 0 && mode==='overtime'
            ? 'Lanjut Check-out' : 'Konfirmasi & Catat Pembayaran'}
        </Button>
      </div>
    </section>
  </div>;
}
