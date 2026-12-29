import { useCallback, useEffect, useRef, useState } from 'react';
import { OwnerBookingHistoricalCorrection } from '@/components/owner-booking-historical-correction';
import { Button } from '@/components/ui/button';
import { AksiPdfStruk } from '@/components/konfirmasi-pembayaran';
import { ReceiptPaymentsButton } from '@/components/receipt-actions';
import { usePaymentConfirmation } from '@/lib/use-payment-confirmation';
import { RupiahInput } from '@/components/rupiah-input';
import { rupiah } from '@/lib/data-contoh';
import { supabase } from '@/integrations/supabase/client';
import { rpc } from '@/lib/data-live';
import { usePeran } from '@/lib/peran';
import { useSesiKasKonteks } from '@/lib/sesi-kas';
import { choosePaymentMethods, amountAfterPaymentSwitch } from '@/lib/payment-method-choice';
import { featureFlags } from '@/lib/feature-flags';
import { rincianPembayaranBooking } from '@/lib/booking-payment-breakdown';
import { recordTransactionPaymentCombined, recordTrainingTransactionPaymentCombined,
  shouldUseCombinedPayment, type CombinedPaymentComponent } from '@/lib/combined-payments';
import type { Database } from '@/integrations/supabase/types';

type BookingRow = Database['public']['Tables']['transactions']['Row'];
type PaymentRow = Database['public']['Tables']['payments']['Row'];
type Method = 'Cash' | 'QRIS' | 'Transfer';
type Snapshot = { transaction: BookingRow; payments: PaymentRow[] };

/** Dashboard-local Check-in Booking: every open/write validates authoritative
 * transaction lifecycle and payments before any charge/check-in RPC. Navigation
 * to /booking and mutation of existing completed transactions are forbidden.
 */
export function DashboardBookingCheckIn({ transactionId, onClose, onSuccess, onUpdated }: {
  transactionId: string;
  onClose: () => void;
  onSuccess: (transactionId: string, transactionNumber: string) => void;
  onUpdated: () => void;
}) {
  const { posisiKode } = usePeran();
  const paymentProof = usePaymentConfirmation();
  const { sessionId, needsAssistedContext, loading: sessionLoading, error: sessionError,
    activeSession, isTraining } = useSesiKasKonteks();
  const allowed = ['owner', 'supervisor', 'receptionist'].includes(posisiKode ?? '');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [committedPayment, setCommittedPayment] = useState(false);
  const [latestPaymentIds,setLatestPaymentIds] = useState<string[]>([]);
  const [paymentProofReady,setPaymentProofReady] = useState(false);
  const [historicalMode, setHistoricalMode] = useState(false);
  const [message, setMessage] = useState('');
  const [methods, setMethods] = useState<Method[]>([]);
  const [amounts, setAmounts] = useState<Partial<Record<Method, string>>>({});
  const paymentAttempt = useRef<{ fingerprint: string; request: string; components: Partial<Record<Method, string>> } | null>(null);

  // SELECTs are RLS-scoped. A missing/incomplete ledger must fail CLOSED:
  // never infer the remaining balance from an incomplete client snapshot.
  const readCurrent = useCallback(async (): Promise<Snapshot> => {
    const [tx, ledger] = await Promise.all([
      supabase.from('transactions').select('*').eq('id', transactionId).single(),
      supabase.from('payments').select('*', { count: 'exact' })
        .eq('transaction_id', transactionId).order('created_at', { ascending: true }),
    ]);
    if (tx.error || !tx.data) throw new Error(tx.error?.message ?? 'Transaksi tidak ditemukan. Periksa riwayat transaksi.');
    if (ledger.error || ledger.count === null || !ledger.data ||
      ledger.count !== ledger.data.length) {
      throw new Error('Riwayat pembayaran belum lengkap. Tidak boleh menagih sebelum verifikasi ulang.');
    }
    return { transaction: tx.data, payments: ledger.data };
  }, [transactionId]);

  const refresh = useCallback(async (resetAmount = false) => {
    const current = await readCurrent();
    setSnapshot(current);
    if (resetAmount && current.transaction.status === 'booking') {
      setMethods([]);
      setAmounts({});
    }
    onUpdated();
    return current;
  }, [readCurrent, onUpdated]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setSnapshot(null);
    setPaymentProofReady(false); setLatestPaymentIds([]);
    setMessage('');
    void readCurrent().then(current => {
      if (!live) return;
      setSnapshot(current);
      if (current.transaction.status === 'booking') {
        setMethods([]);
        setAmounts({});
      }
    }).catch(error => {
      if (live) setMessage(error instanceof Error ? error.message : 'Status Booking belum bisa diverifikasi.');
    }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [readCurrent]);

  const tx = snapshot?.transaction;
  const bill = snapshot && tx ? rincianPembayaranBooking(Number(tx.price_snapshot ?? 0), snapshot.payments) : null;
  const end = tx?.scheduled_check_out ? Date.parse(tx.scheduled_check_out) : NaN;
  const start = tx?.scheduled_check_in ? Date.parse(tx.scheduled_check_in) : NaN;
  const invalidSchedule = !Number.isFinite(start) || !Number.isFinite(end) || end <= start;
  const expired = Boolean(tx?.status === 'booking' && !invalidSchedule && Date.now() >= end);
  const actionable = allowed && Boolean(tx?.status === 'booking') && !invalidSchedule && !expired
    && !loading && !committedPayment && Boolean(bill) && bill!.kelebihan === 0;

  function paymentAttemptFor(items: { method: Method; amount: number }[]) {
    const fingerprint = JSON.stringify({ transactionId, sessionId, items });
    if (paymentAttempt.current?.fingerprint === fingerprint) return paymentAttempt.current;
    const attempt = {
      fingerprint,
      request: crypto.randomUUID(),
      components: Object.fromEntries(items.map(item => [item.method, crypto.randomUUID()])) as Partial<Record<Method, string>>,
    };
    paymentAttempt.current = attempt;
    return attempt;
  }

  async function recordPayment() {
    if (busy || !actionable || !bill || bill.sisa <= 0) return;
    if (!methods.length) { setMessage('Pilih metode pembayaran sesuai transaksi nyata.'); return; }
    if (!sessionId || sessionLoading || sessionError || needsAssistedContext) {
      setMessage(sessionError || 'Sesi kas operasional belum tersedia. Buka sesi kas sebelum menerima pembayaran.');
      return;
    }
    const items = methods.map(method => ({ method, amount: Number(amounts[method] ?? 0) }));
    const total = items.reduce((sum, item) => sum + item.amount, 0);
    if (!items.length || items.some(item => !Number.isSafeInteger(item.amount) || item.amount <= 0) ||
      !Number.isSafeInteger(total) || total <= 0 || total > bill.sisa ||
      new Set(items.map(item => item.method)).size !== items.length ||
      (items.length > 1 && !featureFlags.combinedPayment)) {
      setMessage('Nominal pelunasan harus positif, sesuai sisa tagihan, dan menggunakan metode berbeda.');
      return;
    }

    setBusy(true); setMessage(''); setPaymentProofReady(false); setLatestPaymentIds([]);
    try {
      const current = await readCurrent();
      setSnapshot(current);
      const latest = rincianPembayaranBooking(Number(current.transaction.price_snapshot ?? 0), current.payments);
      if (current.transaction.status !== 'booking' || invalidSchedule ||
        Date.now() >= Date.parse(current.transaction.scheduled_check_out ?? '') ||
        total > latest.sisa || latest.kelebihan > 0) {
        setMessage('Status, jadwal, atau sisa pembayaran telah berubah. Tinjau kembali sebelum menagih.');
        return;
      }
      const attempt = paymentAttemptFor(items);
      const combinedArgs = {
        _transaction_id: current.transaction.id,
        _payments: items.map(item => ({ method: item.method, amount: item.amount,
          idempotency_key: attempt.components[item.method]! })) as CombinedPaymentComponent[],
        _request_idempotency_key: attempt.request,
        _request_fingerprint: attempt.fingerprint,
        _session_id: sessionId,
      };
      const combined = shouldUseCombinedPayment(items.length, featureFlags.combinedPayment);
      const { error } = combined
        ? await (isTraining ? recordTrainingTransactionPaymentCombined(combinedArgs) : recordTransactionPaymentCombined(combinedArgs))
        : await rpc(isTraining ? 'record_training_transaction_payment' : 'record_transaction_payment', {
          _transaction_id: current.transaction.id, _amount: total,
          _method: items[0]!.method,
          _idempotency_key: attempt.components[items[0]!.method],
          _session_id: sessionId,
        });
      if (error) throw new Error(error.message);
      // Successful payment may not yet appear in the client. Never retry a
      // committed charge just because a subsequent SELECT or refresh failed.
      setCommittedPayment(true);
      try {
        const updated = await refresh(true);
        const remaining = rincianPembayaranBooking(Number(updated.transaction.price_snapshot ?? 0), updated.payments).sisa;
        const confirmed = items.map(item=>updated.payments.find(p=>
          p.idempotency_key===attempt.components[item.method] && p.transaction_id===current.transaction.id &&
          p.amount===item.amount && p.method===item.method));
        if(confirmed.every(p=>!!p) && new Set(confirmed.map(p=>p!.id)).size===items.length)
          setLatestPaymentIds(confirmed.map(p=>p!.id));
        setPaymentProofReady(true);
        paymentAttempt.current = null;
        setCommittedPayment(false);
        setMessage(remaining > 0
          ? 'Pembayaran tercatat. Sisa wajib dilunasi: ' + rupiah(remaining)
          : 'Pelunasan tercatat. Total pembayaran sudah lunas; lanjutkan Check-in.');
      } catch (error) {
        setMessage('Pembayaran sudah dicatat, tetapi riwayat belum bisa dibaca ulang. Jangan mengulang pembayaran. ' +
          (error instanceof Error ? error.message : ''));
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Pembayaran belum dapat dipastikan. Periksa riwayat sebelum mencoba kembali.');
    } finally { setBusy(false); }
  }

  async function checkIn() {
    if (busy || !actionable || !bill || bill.sisa > 0) return;
    setBusy(true); setMessage('');
    try {
      const current = await readCurrent();
      setSnapshot(current);
      const freshBill = rincianPembayaranBooking(Number(current.transaction.price_snapshot ?? 0), current.payments);
      if (current.transaction.status !== 'booking' ||
          !current.transaction.scheduled_check_in || !current.transaction.scheduled_check_out ||
          Date.now() >= Date.parse(current.transaction.scheduled_check_out) ||
          freshBill.sisa > 0 || freshBill.kelebihan > 0) {
        setMessage('Booking atau pembayaran sudah berubah. Periksa status resmi sebelum Check-in.');
        return;
      }
      const { data, error } = await rpc(isTraining ? 'check_in_training_booking' : 'check_in_booking',
        isTraining
          ? { _transaction_id: current.transaction.id, _session_id: sessionId }
          : { _transaction_id: current.transaction.id });
      if (error) { setMessage(error.message); return; }
      // This is a confirmation of the already committed RPC; never run it twice.
      onSuccess(current.transaction.id, String(data ?? current.transaction.transaction_number));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Check-in tidak dapat dipastikan. Periksa transaksi.');
    } finally { setBusy(false); }
  }

  if (historicalMode && tx?.status === 'booking' && posisiKode === 'owner') return (
    <OwnerBookingHistoricalCorrection transactionId={tx.id}
      onClose={() => setHistoricalMode(false)}
      onCompleted={() => { onUpdated(); onClose(); }} />
  );

  return <div className="fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-navy-deep/80 p-4 backdrop-blur-sm">
    <section role="dialog" aria-modal="true" aria-label="Check-in Booking di Dashboard"
      className="my-auto w-full max-w-md max-h-[92dvh] space-y-4 overflow-y-auto rounded-2xl border border-gold/30 bg-background p-5 shadow-2xl">
      <header className="flex items-start justify-between gap-3">
        <div><h2 className="text-lg font-bold">Pelunasan & Check-in Booking</h2>
          <p className="text-sm text-muted-foreground">{tx?.transaction_number ?? 'Verifikasi transaksi…'}</p></div>
        
      </header>
      {loading && <p role="status" className="text-sm">Memverifikasi status transaksi dan histori pembayaran…</p>}
      {!loading && tx && tx.status !== 'booking' && <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-50 p-4 text-sm text-amber-950">
        <strong>{tx.status === 'check_out' ? 'SUDAH CHECK-OUT' : tx.status === 'check_in' ? 'SUDAH CHECK-IN' : 'BOOKING TIDAK AKTIF'}</strong>
        <p className="mt-1">Transaksi ini tidak lagi dalam status Booking. Tidak ada pembayaran baru atau Check-in ulang.</p>
      </div>}
      {!loading && tx?.status === 'booking' && bill && <>
        <dl aria-label="Ringkasan DP dan pelunasan" className="divide-y divide-gold/20 rounded-xl border border-gold/25 bg-card text-sm">
          {([
            ['Total tagihan', bill.totalTagihan],
            ['DP diterima', bill.dp],
            ['Pelunasan lainnya', bill.pelunasan],
            ['Total diterima', bill.sudahDibayar],
            ['Sisa wajib dilunasi', bill.sisa],
          ] as const).map(([label, nominal], index) =>
            <div key={label} className={'flex items-center justify-between gap-2 px-4 py-3 ' + (index === 4 ? 'bg-primary-soft font-bold text-primary' : '')}>
              <dt>{label}</dt><dd className="font-bold tabular-nums">{rupiah(nominal)}</dd>
            </div>)}
        </dl>
        {!invalidSchedule && !expired && <p className="text-xs text-muted-foreground">
          Check-in lebih awal untuk P12/P24 dihitung dari waktu aktual, tanpa melebihi jadwal Booking. Saat terlambat, Batas Check-out tetap mengikuti jadwal Booking.
        </p>}
        {invalidSchedule || expired ? <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm font-semibold text-red-600">
          PERLU TINDAKAN · {invalidSchedule ? 'Jadwal Booking belum valid.' : 'Batas Check-out Booking sudah terlewati.'}
          Transaksi tidak otomatis dibatalkan. Hubungi Owner untuk penanganan Booking; jangan lakukan pembayaran atau Check-in ulang di sini.
        </p> : bill.kelebihan > 0 ? <p role="alert" className="text-sm text-destructive">
          Total pembayaran melebihi harga Booking. Periksa detail keuangan; Check-in ditahan.
        </p> : bill.sisa > 0 ? <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
          DP sudah diterima. <strong>Sisa pelunasan {rupiah(bill.sisa)}</strong> wajib dibayar sebelum Check-in.
        </div> : <p role="status" className="rounded-xl border border-green-500/30 bg-green-500/10 p-3 text-sm font-semibold">
          LUNAS · Saldo pembayaran tercatat. Check-in masih memerlukan konfirmasi operator.
        </p>}
        {posisiKode === 'owner' && expired && (
          <Button type="button" variant="outline" className="w-full"
            onClick={() => setHistoricalMode(true)} disabled={busy}>
            Selesaikan Historis (Khusus Owner)
          </Button>
        )}
        {bill.sisa > 0 && actionable && <>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Metode pembayaran">
            {(['Cash', 'QRIS', 'Transfer'] as const).map(method =>
              <Button type="button" key={method} size="sm"
                aria-pressed={methods.includes(method)}
                variant={methods.includes(method) ? 'default' : 'outline'}
                disabled={busy || (!methods.includes(method) && featureFlags.combinedPayment && methods.length >= 2)}
                onClick={() => {
                  const next = choosePaymentMethods(methods, method, featureFlags.combinedPayment);
                  setAmounts(current => {
                    if (!featureFlags.combinedPayment) return amountAfterPaymentSwitch(current, methods, method, false);
                    const copy = { ...current };
                    if (!next.includes(method)) delete copy[method];
                    if (!methods.includes(method)) copy[method] = '';
                    return copy;
                  });
                  setMethods(next); setMessage('');
                }}>{method}</Button>)}
          </div>
          {methods.length === 0 && <p className="text-xs text-muted-foreground">Pilih metode pembayaran sesuai transaksi nyata.</p>}
          {methods.map(method => <label key={method} className="block text-sm">
            Nominal pelunasan {method}
            <RupiahInput className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3"
              min="1" max={bill.sisa} value={amounts[method] ?? ''}
              onChange={value => { setAmounts(current => ({...current, [method]:value})); setMessage(''); }} />
          </label>)}
          <p className="text-xs text-muted-foreground">
            {activeSession ? 'Sesi kas aktif terhubung.' : 'Sesi kas aktif diperlukan untuk mencatat pelunasan.'}
          </p>
          <Button type="button" className="h-12 w-full" disabled={busy || !methods.length || !sessionId || sessionLoading || Boolean(sessionError) || needsAssistedContext}
            onClick={() => void recordPayment()}>{busy ? 'Memproses…' : 'Catat Pembayaran Sisa'}</Button>
        </>}
        {paymentProofReady && <section className="space-y-2 rounded-xl border border-gold/25 p-3">
          <p className="text-sm font-semibold">{bill.sisa===0?'Bukti Pelunasan Booking':'Bukti Pembayaran Booking'}</p>
          <AksiPdfStruk hook={paymentProof} transactionId={tx.id} ringkas />
          {latestPaymentIds.length>0 && <ReceiptPaymentsButton paymentIds={latestPaymentIds} />}
        </section>}
        {actionable && bill.sisa === 0 && <Button type="button" className="h-12 w-full font-bold" disabled={busy}
          onClick={() => void checkIn()}>{busy ? 'Memproses…' : 'Konfirmasi Check-in'}</Button>}
      </>}
      {committedPayment && <p role="alert" className="text-xs font-bold text-amber-600">
        Pembayaran telah diproses; verifikasi riwayat sebelum melakukan tindakan lain.
      </p>}
      {message && <p role="alert" className="rounded-xl border border-gold/25 px-3 py-2 text-sm">{message}</p>}
      <Button type="button" variant="outline" className="w-full" disabled={busy}
        onClick={onClose}>Tutup Popup</Button>
    </section>
  </div>;
}
