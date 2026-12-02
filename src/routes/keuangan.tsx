import { rpc } from "@/lib/data-live";
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Wallet, Banknote, QrCode, Landmark, Percent, RotateCcw, ArrowUpRight, ArrowDownLeft, ClipboardCheck, CalendarDays, ReceiptText, Coins, Check, Search, SlidersHorizontal, Send, BadgeCheck, Clock, Upload, Info, ChartNoAxesCombined, ChevronRight, Layers, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Kerangka } from '@/components/kerangka';
import { RupiahInput } from '@/components/rupiah-input';
import { useTable } from '@/lib/data-live';
import { usePeran } from '@/lib/peran';
import { rupiah } from '@/lib/data-contoh';
import { meta } from '@/lib/meta';
import { useSesiKasKonteks } from '@/lib/sesi-kas';
import { KeuanganArus } from '@/components/keuangan-arus';
import { RiwayatPengeluaranKeuangan } from '@/components/riwayat-pengeluaran-keuangan';
import { RiwayatSetoranKeuangan } from '@/components/riwayat-setoran-keuangan';
import { DetailTransaksi } from '@/components/detail-transaksi';
import { supabase } from '@/integrations/supabase/client';
import { nomorDenganArsip } from '@/lib/demo-archive';
import { canRefundTransactionStatus, canSourceRefundFromSession } from '@/lib/finance-refund-eligibility';
import { reviewClosingCash } from '@/lib/finance-closing-count';
import { closingSessionLedger } from '@/lib/closing-session-ledger';
import '@/components/keuangan.css';

const POLA_NOMOR = /(BTRD[A-Z]*-\d+)/;

function NomorTeks({ teks }: { teks: string }) {
  return <>{teks.split(POLA_NOMOR).map((bagian, i) => (i % 2 ? <span key={i} className="font-mono text-gold">{bagian}</span> : <span key={i}>{bagian}</span>))}</>;
}

const VIEWS = ['Ringkasan', 'Sesi Kas', 'Pengeluaran', 'Setoran', 'Refund', 'Komisi', 'Arus Kas', 'Riwayat', 'Closing'] as const;
type KeuanganView = typeof VIEWS[number];

export const Route = createFileRoute('/keuangan')({
  validateSearch: (search: Record<string, unknown>): { view?: KeuanganView | undefined } => ({
    view: VIEWS.find(view => view === search['view']) ?? undefined,
  }),
  head: () => meta('Keuangan', 'Sesi kas, penerimaan, pengeluaran, closing, dan pengawasan keuangan.'),
  component: HalamanKeuangan,
});

type NumericSummaryValue = number | string | null | undefined;
type Summary = {
  expected_cash?: NumericSummaryValue;
  opening_cash?: NumericSummaryValue;
  cash?: NumericSummaryValue;
  expenses?: NumericSummaryValue;
  refunds?: NumericSummaryValue;
  snapshot?: { expected_cash?: NumericSummaryValue } | null;
  [key: string]: unknown;
};

function angkaRingkasan(value: NumericSummaryValue) {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function angka(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

const panelIcons: Record<string, LucideIcon> = {
  'Sesi Kas': Wallet, 'Sesi Kas Operasional': Wallet, 'Closing Sesi Kas': Layers, 'Aktivitas Keuangan': ReceiptText,
  'Setoran ke Owner': Upload, 'Serah terima DI LACI': Wallet, 'Refund Tamu': RotateCcw, 'Ringkasan Hari Ini': Clock,
  'Arus Kas Operasional': ChartNoAxesCombined, 'Riwayat Closing': ClipboardCheck,
};
const panelKeys: Record<string, string> = { 'Sesi Kas Operasional': 'sesi', 'Closing Sesi Kas': 'closing', 'Aktivitas Keuangan': 'aktivitas', 'Setoran ke Owner': 'setoran', 'Refund Tamu': 'refund', 'Ringkasan Hari Ini': 'ringkasan', 'Serah terima DI LACI': 'handoff', 'Arus Kas Operasional': 'arus' };

// These wrappers are presentation-only; handlers and permission gates stay below.
function Panel({ judul, sub, kanan, children }: { judul: string; sub?: string; kanan?: ReactNode; children: ReactNode }) {
  const Icon = panelIcons[judul] ?? Info;
  const key = panelKeys[judul];
  const paper = key === 'setoran' || key === 'refund';
  return <section id={key ? `keuangan-${key}` : undefined} data-panel={key} className={`kf-panel ${paper ? 'kf-paper' : ''}`}>
    <div className="kf-panel-head">
      <div className="kf-panel-heading">
        <span className="ikon-bulat shrink-0 text-gold"><Icon size={22} aria-hidden="true" /></span>
        <div className="min-w-0"><h2 className="font-serif">{judul}</h2>{sub && <p className="text-muted-foreground">{sub}</p>}</div>
      </div>{kanan}
    </div>{children}
  </section>;
}

function HalamanKeuangan() {
  const { view: tab = 'Ringkasan' } = Route.useSearch();
  const navigate = useNavigate({ from: '/keuangan' });
  const pilihTab = (view: KeuanganView) => {
    void navigate({ search: { view } });
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const { posisiKode, training } = usePeran();
  const isTraining = training.is_training;
  const isOwner = posisiKode === 'owner' && !isTraining;
  const canCloseOthers = !isTraining && (isOwner || posisiKode === 'supervisor');
  const { activeSession: selectedSession, ownSession, needsAssistedContext, selectAssistedSession, refreshSessions, pastMidnight } = useSesiKasKonteks();
  const activeSession = isTraining ? selectedSession : ownSession;
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  // Views are URL-addressable; switching sections changes the displayed
  // module rather than scrolling around one tall mixed finance page.
  const [closingInlineError, setClosingInlineError] = useState('');
  const [closingRefreshing, setClosingRefreshing] = useState(false);
  // The midnight rule opens the *dedicated* Closing view; it does not jump
  // around mixed panels and never submits/finalizes physical money for staff.
  useEffect(() => {
    if (!selectedSession || !pastMidnight || isTraining || tab === 'Closing') return;
    void navigate({ search: { view: 'Closing' }, replace: true });
  }, [selectedSession?.id, pastMidnight, isTraining, tab, navigate]);
  const [summary, setSummary] = useState<Summary>({});
  const [summarySessionId, setSummarySessionId] = useState('');
  const [openingCash, setOpeningCash] = useState('0');
  const [setorCash, setSetorCash] = useState('0');
  const [setorTransfer, setSetorTransfer] = useState('0');
  const [diLaci, setDiLaci] = useState('0');
  const [dibawa, setDibawa] = useState('0');
  const [recipientUserId, setRecipientUserId] = useState('');
  const [closingReason, setClosingReason] = useState('');
  const [physicalCashCount, setPhysicalCashCount] = useState('');
  const [countedClosingReady, setCountedClosingReady] = useState(false);
  const commissionPayoutInFlight = useRef(false);
  const [expenseSearch, setExpenseSearch] = useState('');
  const [filterBuka, setFilterBuka] = useState(false);
  const [filterJenis, setFilterJenis] = useState<'' | 'Penerimaan' | 'Setoran' | 'Pengeluaran' | 'Refund'>('');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositMethod, setDepositMethod] = useState('CASH');
  const [depositBankId, setDepositBankId] = useState('');
  const [depositProof, setDepositProof] = useState('');
  const depositInFlight = useRef(false);
  const depositAttempt = useRef({ fingerprint: '', key: '' });
  const [depositPopup, setDepositPopup] = useState<{ title: string; body: string } | null>(null);
  const [refundTransactionId, setRefundTransactionId] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [refundSourceType, setRefundSourceType] = useState('OWNER_FUNDS');
  const [refundSourceSessionId, setRefundSourceSessionId] = useState('');
  const refundInFlight = useRef(false);
  const refundAttempt = useRef({ fingerprint: '', key: '' });
  const [refundPage, setRefundPage] = useState(0);
  const [handoffActual, setHandoffActual] = useState('');
  const [handoffReason, setHandoffReason] = useState('');

  const sessions = useTable('finance_cash_sessions');
  const deposits = useTable('finance_deposits');
  const pendingDepositForSession = selectedSession
    ? deposits.rows.find(item => item.session_id === selectedSession.id && item.status === 'MENUNGGU_KONFIRMASI_OWNER')
    : undefined;
  const banks = useTable('finance_bank_accounts');
  const employees = useTable('employees');
  const handoffs = useTable('finance_drawer_handoffs');
  const expenses = useTable('finance_expenses');
  const transactions = useTable('transactions');
  const [detailTrx, setDetailTrx] = useState<string | null>(null);
  const payments = useTable('payments');
  const refunds = useTable('finance_refunds', isOwner);

  // Fail closed until the server confirms support for the counted-cash contract.
  // The UI can be published ahead of the migration without submitting a false Closing.
  useEffect(() => {
    let cancelled = false;
    setCountedClosingReady(false);
    if (selectedSession?.id && !isTraining) {
      void rpc('finance_closing_count_contract_version').then(({ data, error }) => {
        if (!cancelled) setCountedClosingReady(!error && Number(data) === 1);
      });
    }
    return () => { cancelled = true; };
  }, [selectedSession?.id, isTraining]);

  async function refreshFinance() {
    await Promise.all([refreshSessions(), sessions.refresh(), deposits.refresh(), payments.refresh(), refunds.refresh(), banks.refresh(), employees.refresh(), handoffs.refresh(), expenses.refresh()]);
    if (selectedSession) {
      const { data } = await rpc(isTraining ? 'get_training_finance_session_summary' : 'get_finance_session_summary', {
        _session_id: selectedSession.id,
      });
      setSummary((data as Summary | null) ?? {});
      setSummarySessionId(data ? selectedSession.id : '');
    }
  }

  useEffect(() => {
    let cancelled = false;
    setSummary({});
    setSummarySessionId('');
    setSetorCash('0');
    setSetorTransfer('0');
    setDiLaci('0');
    setDibawa('0');
    setRecipientUserId('');
    setClosingReason('');
    setPhysicalCashCount('');
    setClosingInlineError('');
    if (selectedSession) {
      const sessionId = selectedSession.id;
      void rpc(isTraining ? 'get_training_finance_session_summary' : 'get_finance_session_summary', { _session_id: sessionId }).then(({ data, error }) => {
        if (cancelled) return;
        setSummary(error ? {} : (data as Summary | null) ?? {});
        setSummarySessionId(!error && data ? sessionId : '');
      });
    }
    return () => { cancelled = true; };
  }, [isTraining, selectedSession?.id]);

  async function run(action: () => Promise<{ error?: { message: string } | null }>) {
    setBusy(true);
    setMessage('');
    try {
      const result = await action();
      if (result.error) setMessage(result.error.message);
      else await refreshFinance();
    } finally {
      setBusy(false);
    }
  }

  async function openSession() {
    await run(async () => {
      const { error } = await rpc('open_finance_cash_session', { _opening_cash: angka(openingCash) });
      return { error };
    });
  }

  const expectedCash = summarySessionId !== selectedSession?.id ? null : angkaRingkasan(summary.expected_cash)
    ?? angkaRingkasan(summary.snapshot?.expected_cash)
    ?? (() => {
      const openingCash = angkaRingkasan(summary.opening_cash);
      const cashReceived = angkaRingkasan(summary.cash);
      const expensesTotal = angkaRingkasan(summary.expenses);
      const refundsTotal = angkaRingkasan(summary.refunds);
      const sessionExpenseRows = expenses.rows.filter((expense) => expense.session_id === selectedSession?.id);
      const visibleExpenseTotal = sessionExpenseRows.reduce((total, expense) => total + Number(expense.amount), 0);
      const cashExpenseTotal = sessionExpenseRows
        .filter((expense) => expense.method.toUpperCase() === 'CASH')
        .reduce((total, expense) => total + Number(expense.amount), 0);
      const expensesAreComplete = expensesTotal !== null
        && Math.abs(visibleExpenseTotal - expensesTotal) < 0.005;
      if (openingCash === null || cashReceived === null || refundsTotal !== 0 || !expensesAreComplete) return null;
      return openingCash + cashReceived - cashExpenseTotal;
    })();
  const hasExpectedCash = expectedCash !== null;
  const cashDeficit = hasExpectedCash && expectedCash < 0;

  function showClosingError(error: string, field: 'physical' | 'allocation' | 'reason' | 'status' = 'status') {
    setClosingInlineError(error);
    // Errors belong next to the Closing form, not only in the message box at
    // the top of Keuangan (far outside the operator's viewport).
    const elementId = field === 'physical' ? 'closing-physical-field'
      : field === 'allocation' ? 'closing-allocation-field'
      : field === 'reason' ? 'closing-reason-field'
      : 'closing-inline-error';
    window.requestAnimationFrame(() => {
      const el = document.getElementById(elementId);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
    });
  }

  async function closeSession() {
    if (!selectedSession || busy) return;
    // The LIVE Closing RPC already subtracts finance_expenses in Cash.
    // Only a recorded, physically paid KOMISI expense can reduce the count.
    if (!retroCommission.isSuccess || expenses.loading || expenses.error || !commissionPayoutComplete) {
      showClosingError('Komisi wajib dihitung dan dibayar tunai terlebih dahulu, lalu dicatat di Pengeluaran Komisi. Tidak boleh Closing sebelum rekonsiliasi berhasil.', 'status');
      return;
    }
    // Re-read both the official commission and expected balance at the moment
    // of Closing, so new payments/expenses in another device cannot be hidden
    // by a 20-second UI cache.
    const [freshCommission, freshSummary, freshCashOut] = await Promise.all([
      rpc('read_finance_retro_commission', { _session_id: selectedSession.id }),
      rpc('get_finance_session_summary', { _session_id: selectedSession.id }),
      supabase.from('finance_expenses').select('category,method,amount,note').eq('session_id', selectedSession.id),
    ]);
    const latestPayable = Number(freshCommission.data?.payable_total);
    const latestExpectedCash = Number(freshSummary.data?.expected_cash);
    const latestPaidCash = (freshCashOut.data ?? [])
      .filter(e => e.method === 'CASH' && e.category.trim().toUpperCase() === 'KOMISI')
      .reduce((sum,e) => sum + Number(e.amount), 0);
    const latestAmbiguous = (freshCashOut.data ?? []).some(e => e.category.trim().toUpperCase() !== 'KOMISI' && /komisi/i.test(e.note || ''));
    if (freshCommission.error || freshSummary.error || freshCashOut.error ||
      !Number.isSafeInteger(latestPayable) || !Number.isFinite(latestExpectedCash) ||
      latestPayable !== commissionDue || latestPaidCash !== latestPayable ||
      latestExpectedCash !== expectedCash || latestAmbiguous) {
      showClosingError('Saldo atau komisi berubah atau belum dapat diverifikasi. Muat ulang sesi sebelum Final Closing, jangan mengubah angka uang fisik secara manual.', 'status');
      return;
    }
    const allocationCash = cashDeficit ? 0 : angka(setorCash) + angka(diLaci) + angka(dibawa);
    const review = reviewClosingCash(expectedCash, physicalCashCount, allocationCash, closingReason);
    if (!review.ok) {
      const field = !/^\d+$/.test(physicalCashCount.trim()) ? 'physical'
        : allocationCash !== Number(physicalCashCount) ? 'allocation'
        : !closingReason.trim() ? 'reason' : 'status';
      showClosingError(review.error, field);
      return;
    }
    const { counted, difference } = review;
    if (angka(diLaci) > 0 && !recipientUserId) {
      showClosingError('Pilih penerima uang Di Laci sebelum Final Closing.', 'allocation');
      return;
    }
    const transferTercatat = Number(summary['transfer'] ?? 0);
    if (!Number.isFinite(transferTercatat) || angka(setorTransfer) !== transferTercatat) {
      showClosingError('Alokasi Setor Transfer harus sama dengan penerimaan Transfer sesi.', 'allocation');
      return;
    }
    if (!countedClosingReady) {
      showClosingError('Kontrak hitung kas fisik belum aktif di backend. Closing tetap dilindungi; muat ulang setelah sinkronisasi.', 'status');
      return;
    }
    const { data: contractVersion, error: contractError } = await rpc('finance_closing_count_contract_version');
    if (contractError || Number(contractVersion) !== 1) {
      setCountedClosingReady(false);
      showClosingError('Versi backend Closing tidak cocok. Muat ulang setelah sinkronisasi selesai.', 'status');
      return;
    }
    setClosingInlineError('');
    if (!window.confirm(`Finalkan sesi kas? Cash fisik setelah komisi dibayar: ${rupiah(counted)}; komisi tercatat: ${rupiah(commissionPaidCash)}; saldo Cash yang diharapkan: ${expectedCash === null ? 'tidak tersedia' : rupiah(expectedCash)}; selisih: ${rupiah(difference)}. Sesi FINAL tidak bisa diubah.`)) return;
    await run(async () => {
      const { error } = await rpc('close_finance_cash_session', {
        _session_id: selectedSession.id,
        _allocation: {
          physical_cash_count: counted,
          setor_cash: cashDeficit ? 0 : angka(setorCash),
          setor_transfer: angka(setorTransfer),
          di_laci: cashDeficit ? 0 : angka(diLaci),
          dibawa: cashDeficit ? 0 : angka(dibawa),
          recipient_user_id: cashDeficit ? null : recipientUserId || null,
        },
        _reason: closingReason,
      });
      if (error) showClosingError(error.message);
      return { error };
    });
  }

  async function payCommissionCash() {
    if (!selectedSession || selectedSession.status !== 'OPEN' || isTraining || busy || commissionPayoutInFlight.current) return;
    if (expenses.loading || expenses.error || !retroCommission.isSuccess || commissionDue === null || expectedCash === null) {
      showClosingError('Perhitungan komisi atau pengeluaran belum dapat diverifikasi. Jangan mencatat pembayaran.', 'status');
      return;
    }
    if (commissionDue <= 0 || commissionPaidCash >= commissionDue) return;
    if (commissionPayoutRows.length > 0 || ambiguousCommissionExpenses) {
      showClosingError('Ada pembayaran/pengeluaran yang berkaitan dengan komisi. Owner harus merekonsiliasi agar tidak terpotong dua kali.', 'status');
      return;
    }
    if (commissionRecipientIds.length !== 1) {
      showClosingError('Penerima komisi tidak tunggal atau belum jelas. Perlu pemeriksaan Owner sebelum membayar komisi.', 'status');
      return;
    }
    if (commissionDue > expectedCash) {
      showClosingError('Cash sesi tidak cukup membayar komisi. Jangan menggunakan talangan pribadi; minta Owner menentukan sumber dana.', 'status');
      return;
    }
    const { data: liveCommission, error: liveCommissionError } = await rpc('read_finance_retro_commission', { _session_id: selectedSession.id });
    if (liveCommissionError || Number(liveCommission?.payable_total) !== commissionDue) {
      showClosingError('Komisi sesi telah berubah. Muat ulang dan periksa nominal terbaru sebelum uang diserahkan.', 'status');
      return;
    }
    const payee = nama(commissionRecipientIds[0]);
    if (!window.confirm(`Komisi ${rupiah(commissionDue)} benar-benar sudah diserahkan secara TUNAI kepada ${payee}? Setelah konfirmasi, Kas Keluar KOMISI akan dicatat dan mengurangi Cash sesi.`)) return;
    commissionPayoutInFlight.current = true;
    setBusy(true); setMessage('');
    try {
      const { data, error } = await rpc('record_finance_expense', {
        // The session UUID is a stable unique idempotency key across tabs/devices.
        _idempotency_key: selectedSession.id, _session_id: selectedSession.id,
        _amount: commissionDue, _method: 'CASH', _category: 'KOMISI',
        _note: `Pembayaran komisi sesi ${selectedSession.operational_date} kepada ${payee}; nominal resmi pembulatan satu kali`,
      });
      if (error) throw new Error(error.message);
      if (typeof data !== 'string' || !data) throw new Error('Identitas pengeluaran Komisi belum terkonfirmasi');
      // Existing RPC returns a previous record on repeated idempotency_key.
      // Verify its source and amount before telling the operator it succeeded.
      const { data: recorded, error: readError } = await supabase.from('finance_expenses')
        .select('id,session_id,amount,method,category').eq('id', data).maybeSingle();
      if (readError || !recorded || recorded.session_id !== selectedSession.id ||
        recorded.category?.toUpperCase() !== 'KOMISI' || recorded.method !== 'CASH' ||
        Number(recorded.amount) !== commissionDue) {
        throw new Error('Catatan pembayaran perlu diverifikasi. Muat ulang riwayat pengeluaran; jangan membayar lagi.');
      }
      await refreshFinance();
      setMessage(`Komisi ${rupiah(commissionDue)} berhasil dicatat sebagai Kas Keluar KOMISI. Hitung Cash fisik setelah uang diserahkan.`);
    } catch (e) {
      setMessage(`Pembayaran Komisi belum dapat diverifikasi: ${e instanceof Error ? e.message : 'Koneksi terputus'}. Periksa Riwayat Pengeluaran sebelum mengulang.`);
    } finally {
      commissionPayoutInFlight.current = false;
      setBusy(false);
    }
  }

  async function submitDeposit() {
    if (!selectedSession || busy || depositInFlight.current || deposits.loading || deposits.error) return;
    if (pendingDepositForSession) {
      setMessage('Sesi ini sudah memiliki pengajuan Setoran yang menunggu persetujuan Owner.');
      return;
    }
    const amount = Number(depositAmount);
    if (!depositAmount.trim() || !Number.isSafeInteger(amount) || amount <= 0) {
      setMessage('Nominal setoran wajib berupa rupiah bulat lebih dari nol.');
      return;
    }
    if (depositMethod === 'Transfer') {
      if (!depositBankId || !banks.rows.some((bank) => bank.active && bank.id === depositBankId)) {
        setMessage('Metode Transfer memerlukan rekening Owner aktif yang dipilih.');
        return;
      }
      if (!depositProof.trim()) {
        setMessage('Bukti atau referensi transfer wajib diisi.');
        return;
      }
    }
    const payload = {
      _session_id: selectedSession.id,
      _method: depositMethod,
      _amount: angka(depositAmount),
      _bank_account_id: depositMethod === 'Transfer' ? depositBankId || null : null,
      _proof_ref: depositProof,
    };
    const fingerprint = JSON.stringify(payload);
    if (depositAttempt.current.fingerprint !== fingerprint)
      depositAttempt.current = { fingerprint, key: crypto.randomUUID() };
    depositInFlight.current = true;
    setBusy(true);
    setMessage('');
    let submitted = false;
    try {
      const { error } = await rpc(isTraining ? 'create_training_finance_deposit' : 'create_finance_deposit', {
        ...payload, _idempotency_key: depositAttempt.current.key,
      });
      if (error) throw new Error(error.message);
      submitted = true;
      setDepositPopup({
        title: isOwner ? 'Pengajuan Setoran Owner Berhasil' : 'Pengajuan Setoran Berhasil',
        body: `Setoran ${rupiah(amount)} berhasil dicatat dan menunggu konfirmasi Owner.`,
      });
      await refreshFinance();
    } catch (e) {
      const reason = e instanceof Error ? e.message : 'Koneksi terputus';
      setMessage(submitted ? `Setoran berhasil dibuat, tetapi gagal memuat ulang: ${reason}`
        : `Pengajuan belum dapat dikonfirmasi: ${reason}. Jangan ubah rincian ketika mencoba ulang.`);
    } finally { depositInFlight.current = false; setBusy(false); }
  }


  async function refund() {
    if (!isOwner || busy || refundInFlight.current || !refundTransactionId || !(angka(refundAmount) > 0) || !refundReason.trim()) return;
    const target = transactions.rows.find((item) => item.id === refundTransactionId);
    if (!target || !canRefundTransactionStatus(target.status)) {
      setMessage('Pembayaran Booking tidak dapat direfund. Pilih transaksi Check-in atau Selesai yang memenuhi ketentuan.');
      return;
    }
    if (refundSourceType !== 'OWNER_FUNDS' &&
      !sessions.rows.some((session) => session.id === refundSourceSessionId &&
        canSourceRefundFromSession(session.status))) {
      setMessage('Sumber dana refund wajib berasal dari sesi kas OPEN atau Dana Owner. Sesi FINAL tidak boleh dipilih.');
      return;
    }
    const payload = { _transaction_id: refundTransactionId, _amount: angka(refundAmount), _refund_method: refundMethod, _source_type: refundSourceType, _source_session_id: refundSourceType === 'OWNER_FUNDS' ? null : refundSourceSessionId || null, _reason: refundReason.trim() };
    const fingerprint = JSON.stringify(payload);
    if (refundAttempt.current.fingerprint !== fingerprint) refundAttempt.current = { fingerprint, key: crypto.randomUUID() };
    refundInFlight.current = true; setBusy(true); setMessage('');
    let confirmed = false;
    try {
      const { data, error } = await rpc('create_finance_refund', { ...payload, _idempotency_key: refundAttempt.current.key });
      if (error) throw new Error(error.message);
      if (typeof data !== 'string' || !data) throw new Error('Hasil Refund belum dapat dikonfirmasi. Ulangi permintaan yang sama; jangan ubah nominal.');
      confirmed = true;
      setRefundAmount(''); setRefundReason(''); setRefundPage(0);
      setMessage(`Refund ${rupiah(payload._amount)} berhasil dicatat. ID: ${data}. Lihat Riwayat Refund Owner di bawah.`);
      await refreshFinance();
    } catch (e) {
      const reason = e instanceof Error ? e.message : 'Koneksi terputus.';
      setMessage(confirmed ? `Refund sudah berhasil dicatat. Tampilan belum diperbarui: ${reason}` : `Refund belum dapat dikonfirmasi: ${reason} Jika mengulang, gunakan rincian yang sama agar tidak tercatat dua kali.`);
    } finally { refundInFlight.current = false; setBusy(false); }
  }

  async function decideDeposit(id: string, status: 'DITERIMA' | 'DITOLAK' | 'BELUM_DITERIMA') {
    if (!isOwner || busy) return;
    await run(async () => {
      const { error } = await rpc('decide_finance_deposit', { _deposit_id: id, _status: status, _reason: status === 'DITERIMA' ? '' : 'Perlu tindak lanjut Owner' });
      return { error };
    });
  }

  async function confirmHandoff(id: string) {
    if (!handoffActual) return;
    await run(async () => {
      const { error } = await rpc('confirm_finance_drawer_handover', {
        _handoff_id: id,
        _actual_amount: angka(handoffActual),
        _reason: handoffReason,
      });
      return { error };
    });
  }

  const sid = selectedSession?.id;
  // Corrections approved by Owner are recorded separately; no historic
  // payments, transaction snapshots or FINAL cash sessions are rewritten.
  const retroCommission = useQuery({
    queryKey: ['finance-retro-commission', sid],
    enabled: Boolean(sid) && !isTraining,
    queryFn: async () => {
      const { data, error } = await rpc('read_finance_retro_commission', { _session_id: sid });
      if (error) throw new Error(error.message);
      if (!data || typeof data !== 'object') throw new Error('Ringkasan koreksi komisi tidak tersedia');
      const total = Number(data.total_delta);
      const events = Number(data.events);
      if (!Number.isFinite(total) || total < 0 || !Number.isSafeInteger(events) || events < 0) {
        throw new Error('Jumlah koreksi komisi tidak valid');
      }
      const byPayment: Record<string, number> = {};
      const raw = data.by_payment as Record<string, unknown> | undefined;
      for (const [id, amount] of Object.entries(raw ?? {})) {
        const delta = Number(amount);
        if (!Number.isFinite(delta) || delta < 0) throw new Error('Koreksi per pembayaran tidak valid');
        byPayment[id] = delta;
      }
      const payable = Number(data.payable_total);
      const rawTotal = Number(data.raw_total);
      const roundingReduction = Number(data.rounding_reduction);
      const sessionRemainder = Number(data.session_remainder);
      if (![payable, rawTotal, roundingReduction, sessionRemainder].every(Number.isFinite)
          || roundingReduction < 0 || sessionRemainder < 0 || Math.abs((rawTotal - roundingReduction) - payable) > 0.001) {
        throw new Error('Perhitungan final komisi sesi belum valid');
      }
      if (data.rounding_scope !== 'SESSION_PERCENTAGE_TOTAL_FLOOR_RP1000') {
        throw new Error('Aturan pembulatan komisi backend belum tersinkronisasi');
      }
      return { total, events, byPayment, payable, rawTotal, roundingReduction, sessionRemainder };
    },
    refetchInterval: 20_000,
    staleTime: 10_000,
  });
  const retroReady = retroCommission.isSuccess;
  const retroTotal = retroCommission.isSuccess ? retroCommission.data.total : 0;
  // Canonical payable commission is the sum of ALL percentage events (including
  // approved historic raw adjustment), rounded down once per session.
  const komisiSesiDenganKoreksi = retroCommission.isSuccess
    ? retroCommission.data.payable
    : null;
  const koreksiPerPembayaran = (id: string) => retroCommission.isSuccess
    ? retroCommission.data.byPayment[id] ?? 0
    : 0;
  const sessionPayments = payments.rows.filter((payment) => payment.cash_session_id === sid);
  const sessionDeposits = deposits.rows.filter((deposit) => deposit.session_id === sid);
  const sessionExpenses = expenses.rows.filter((expense) => expense.session_id === sid);
  const sessionRefunds = refunds.rows.filter((item) => item.source_session_id === sid);
  const closingLedger = closingSessionLedger(sessionPayments, sessionExpenses);
  const commissionDue = retroCommission.isSuccess ? retroCommission.data.payable : null;
  const commissionPayoutRows = sessionExpenses.filter(e => e.method === 'CASH' && e.category.trim().toUpperCase() === 'KOMISI');
  const commissionPaidCash = commissionPayoutRows.reduce((sum, e) => sum + Number(e.amount), 0);
  const ambiguousCommissionExpenses = sessionExpenses.some(e =>
    e.category.trim().toUpperCase() !== 'KOMISI' && /komisi/i.test(e.note || ''));
  const commissionRecipientIds = [...new Set(sessionPayments
    .filter(p => Number(p.commission_amount ?? 0) > 0 && p.commission_recipient)
    .map(p => p.commission_recipient as string))];
  const commissionRemaining = commissionDue === null ? null : Math.max(0, commissionDue - commissionPaidCash);
  const commissionCashBeforePayout = expectedCash === null ? null : expectedCash + commissionPaidCash;
  const commissionPayoutComplete = commissionDue !== null &&
    commissionPaidCash === commissionDue && commissionPayoutRows.length <= 1 &&
    !ambiguousCommissionExpenses && !expenses.error && !expenses.loading &&
    (commissionDue === 0 || commissionRecipientIds.length === 1);

  const ownerRefundHistory = useQuery({
    queryKey: ['finance-owner-refund-history', isOwner, refundPage, refunds.rows.map(row => row.id)],
    enabled: isOwner,
    queryFn: async () => {
      const { data, error } = await supabase.from('finance_refunds')
        .select('id,transaction_id,amount,refund_method,source_type,source_session_id,reason,created_at')
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(refundPage * 20, refundPage * 20 + 20);
      if (error) throw error;
      return { rows: data.slice(0, 20), hasNext: data.length > 20 };
    },
  });
  const byMethod = (method: string) => sessionPayments.filter((payment) => payment.method.toUpperCase() === method.toUpperCase());
  const total = (rows: { amount: number }[]) => rows.reduce((sum, row) => sum + Number(row.amount), 0);
  const nama = (id?: string | null) => !id
    ? 'Identitas petugas tidak tercatat'
    : employees.rows.find((employee) => employee.user_id === id)?.name ?? 'Profil petugas tidak tersedia';
  const missingIds = [...new Set([...sessionPayments, ...sessionRefunds, ...(isOwner ? ownerRefundHistory.data?.rows ?? [] : [])].map(row => row.transaction_id))]
    .filter(id => !transactions.rows.some(row => row.id === id)).sort();
  const jejakTrx = useQuery({
    queryKey: ['keuangan-jejak-trx', missingIds],
    enabled: missingIds.length > 0,
    queryFn: async () => {
      const rows = [];
      for (let i = 0; i < missingIds.length; i += 100) {
        const { data, error } = await supabase.from('transactions').select('*').in('id', missingIds.slice(i, i + 100));
        if (error) throw error;
        rows.push(...data);
      }
      return rows;
    },
  });
  const nomorTrx = (id: string) => {
    const trx = transactions.rows.find(row => row.id === id) ?? jejakTrx.data?.find(row => row.id === id);
    return trx ? nomorDenganArsip(trx) : 'Transaksi';
  };
  const tanggalPanjang = selectedSession
    ? new Date(`${selectedSession.operational_date}T00:00:00+07:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
    : '';
  const totalCash = Number(summary['cash'] ?? 0);
  const totalQris = Number(summary['qris'] ?? 0);
  const totalTransfer = Number(summary['transfer'] ?? 0);
  const closingLedgerReady = summarySessionId === selectedSession?.id &&
    !payments.loading && !payments.error && !expenses.loading && !expenses.error;
  const closingLedgerMismatch = closingLedgerReady && (
    Math.abs(closingLedger.cash.amount - totalCash) > .005 ||
    Math.abs(closingLedger.qris.amount - totalQris) > .005 ||
    Math.abs(closingLedger.transfer.amount - totalTransfer) > .005 ||
    Math.abs(closingLedger.pengeluaran.amount - Number(summary['expenses'] ?? 0)) > .005
  );
  async function refreshClosingReadOnly() {
    if (closingRefreshing) return;
    setClosingRefreshing(true);
    try { await refreshFinance(); }
    catch (err) { setClosingInlineError(err instanceof Error ? err.message : 'Rekap Closing gagal dimuat ulang.'); }
    finally { setClosingRefreshing(false); }
  }
  const confirmedDeposits = sessionDeposits.filter((deposit) => deposit.status === 'DITERIMA');
  const waitingDeposits = sessionDeposits.filter((deposit) => deposit.status === 'MENUNGGU_KONFIRMASI_OWNER');
  // Owner-facing warning only: do not silently reject, accept, delete or
  // deduplicate financial requests. Compare all pending requests against the
  // immutable FINAL snapshot for the same session.
  const pendingBySession = new Map<string, { count: number; amount: number }>();
  for (const item of deposits.rows.filter(deposit => deposit.status === 'MENUNGGU_KONFIRMASI_OWNER')) {
    const prev = pendingBySession.get(item.session_id) ?? { count: 0, amount: 0 };
    pendingBySession.set(item.session_id, { count: prev.count + 1, amount: prev.amount + Number(item.amount) });
  }
  const depositAuditAlerts = [...pendingBySession.entries()].flatMap(([sessionId, pending]) => {
    const session = sessions.rows.find(item => item.id === sessionId);
    if (!session || session.status !== 'FINAL') return [];
    const snapshot = session.closing_snapshot && typeof session.closing_snapshot === 'object' &&
      !Array.isArray(session.closing_snapshot) ? session.closing_snapshot as Record<string, unknown> : null;
    if (!snapshot) return [];
    const plannedCash = Number(snapshot['setor_cash']);
    if (!Number.isFinite(plannedCash) || pending.amount <= plannedCash) return [];
    return [{ sessionId, day: session.operational_date, ...pending, plannedCash }];
  });

  type Aktivitas = { id: string; transactionId?: string; waktu: string; jenis: 'Penerimaan' | 'Setoran' | 'Pengeluaran' | 'Refund'; ket: string; metode: string; nominal: number; petugas: string };
  const aktivitas: Aktivitas[] = [
    ...sessionPayments.map((payment) => ({ id: `p-${payment.id}`, transactionId: payment.transaction_id, waktu: payment.created_at, jenis: 'Penerimaan' as const, ket: `Pembayaran ${nomorTrx(payment.transaction_id)}`, metode: payment.method, nominal: Number(payment.amount), petugas: nama(payment.recorded_by) })),
    ...sessionDeposits.map((deposit) => ({ id: `d-${deposit.id}`, waktu: deposit.created_at, jenis: 'Setoran' as const, ket: 'Setoran ke rekening owner', metode: deposit.method, nominal: Number(deposit.amount), petugas: nama(deposit.submitted_by) })),
    ...sessionExpenses.map((expense) => ({ id: `e-${expense.id}`, waktu: expense.created_at, jenis: 'Pengeluaran' as const, ket: [expense.expense_number, expense.category, expense.note].filter(Boolean).join(' · '), metode: expense.method, nominal: Number(expense.amount), petugas: nama(expense.recorded_by) })),
    ...sessionRefunds.map((item) => ({ id: `r-${item.id}`, transactionId: item.transaction_id, waktu: item.created_at, jenis: 'Refund' as const, ket: `Refund ${nomorTrx(item.transaction_id)} - ${item.reason}`, metode: item.refund_method, nominal: Number(item.amount), petugas: nama(item.created_by) })),
  ]
    .filter((row) => !filterJenis || row.jenis === filterJenis)
    .filter((row) => {
      const term = expenseSearch.trim().toLowerCase();
      return !term || [row.ket, row.metode, String(row.nominal), row.jenis].some((value) => value.toLowerCase().includes(term));
    })
    .sort((a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime());

  const warnaJenis: Record<Aktivitas['jenis'], string> = {
    Penerimaan: 'bg-siap text-siap-foreground',
    Setoran: 'bg-gold/15 text-gold',
    Pengeluaran: 'bg-bahaya text-bahaya-foreground',
    Refund: 'bg-bahaya text-bahaya-foreground',
  };
  const input = 'h-11 min-w-0 w-full rounded-md border border-input bg-background/60 px-3 text-sm';
  const label = 'block min-w-0 text-xs text-muted-foreground';

  return (
    <Kerangka judul="Keuangan" keterangan="Penerimaan, sesi kas, closing, dan pengawasan dana operasional.">
      <div className="kf-halaman">
      <nav className="kf-tabs" aria-label="Bagian Keuangan">
        {([
          ['Ringkasan', ChartNoAxesCombined], ['Sesi Kas', Wallet], ['Pengeluaran', ArrowUpRight], ['Setoran', Upload],
          ['Refund', RotateCcw], ['Komisi', Percent], ['Arus Kas', ChartNoAxesCombined],
          ['Riwayat', ReceiptText], ['Closing', ClipboardCheck],
        ] as const).filter(([label]) => label !== 'Refund' || isOwner).map(([label, Icon]) =>
          <Button key={label} type="button" variant="outline" aria-pressed={tab === label}
            onClick={() => pilihTab(label)}><Icon size={17} aria-hidden="true" />{label}</Button>)}
      </nav>
      {needsAssistedContext && <p role="alert" className="mb-4 rounded-md bg-secondary px-3 py-2 text-sm">Pilih sesi kas OPEN melalui Bantu Sesi Aktif. Sesi tidak dialihkan otomatis.</p>}
      {isOwner && tab === 'Ringkasan' && depositAuditAlerts.length > 0 && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/60 bg-amber-950/25 p-4 text-sm text-amber-100">
          <div><strong>Setoran perlu diaudit sebelum konfirmasi</strong><p className="mt-1 text-xs">Ada pengajuan setoran pada sesi FINAL yang totalnya melebihi alokasi Cash Closing. Jangan langsung menyetujui permintaan berulang.</p></div>
          <Button type="button" variant="outline" onClick={() => pilihTab('Setoran')}>Periksa Pengajuan Setoran</Button>
        </div>
      )}
      {message && <p role="alert" className="mb-4 rounded-md bg-secondary px-3 py-2 text-sm">{message}</p>}
      {isTraining && (
        <p className="mb-4 rounded-md bg-perlu px-3 py-2 text-sm text-perlu-foreground">
          Training aktif sampai {training.ends_on ?? 'tanggal selesai'}; sesi kas milik Supervisor/Owner ditentukan otomatis. Peserta tidak dapat membuka atau menutup sesi.
        </p>
      )}
      {!activeSession && !isTraining && (
        <div className="mb-5"><Panel judul="Sesi Kas" sub="Buka sesi kas sebelum menerima pembayaran.">
          <div className="flex items-end gap-2"><label className={label}><span className="mb-1.5 block">Saldo Awal</span><RpInput value={openingCash} onChange={setOpeningCash} /></label><Button disabled={busy} onClick={() => void openSession()}>Buka Sesi</Button></div>
        </Panel></div>
      )}
      {selectedSession && (tab === 'Ringkasan' || tab === 'Sesi Kas') && (
        <div className="kf-kpis grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7">
          {([
            ['Penerimaan Sesi', summary['payments_total'], sessionPayments.length, ArrowDownLeft, 'bg-siap text-siap-foreground', 'pembayaran'],
            ['Cash', summary['cash'], byMethod('CASH').length, Banknote, 'bg-gold/15 text-gold', 'pembayaran'],
            ['QRIS', summary['qris'], byMethod('QRIS').length, QrCode, 'bg-gold/15 text-gold', 'pembayaran'],
            ['Transfer', summary['transfer'], byMethod('Transfer').length, Landmark, 'bg-gold/15 text-gold', 'pembayaran'],
            ['Komisi', komisiSesiDenganKoreksi, retroReady ? new Set(sessionPayments.filter((payment) => Number(payment.commission_amount ?? 0) + koreksiPerPembayaran(payment.id) > 0).map(payment => payment.transaction_id)).size : 0, Percent, 'bg-gold/15 text-gold', 'transaksi'],
            ['Refund', summary['refunds'], sessionRefunds.length, RotateCcw, 'bg-bahaya text-bahaya-foreground', 'refund'],
            ['Pengeluaran', summary['expenses'], sessionExpenses.length, ArrowUpRight, 'bg-bahaya text-bahaya-foreground', 'pengeluaran'],
          ] as const).map(([judul, nilai, jumlah, Icon, warna, satuan]) => (
            <button type="button" key={judul} onClick={() => pilihTab(judul === 'Komisi' ? 'Komisi' : judul === 'Pengeluaran' ? 'Pengeluaran' : judul === 'Refund' && isOwner ? 'Refund' : 'Riwayat')}
              title={`Buka rincian ${judul}`} className="panel-mewah flex min-w-0 flex-col gap-2 p-3.5 text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${warna}`}><Icon size={18} aria-hidden="true" /></span>
              <div className="min-w-0">
                <p className="truncate text-sm leading-snug text-foreground">{judul}</p>
                <p className="mt-1 whitespace-nowrap text-lg font-semibold leading-snug tabular-nums">{judul === 'Komisi' && !retroReady ? '—' : rupiah(Number(nilai ?? 0))}</p>
                <p className="text-xs text-muted-foreground">{judul === 'Komisi' && !retroReady ? '—' : jumlah} {satuan}</p>
              </div>
            </button>
          ))}
        </div>
      )}
      {selectedSession && tab === 'Komisi' && (
        <section id="keuangan-komisi" className="kf-panel" data-panel="komisi" aria-label="Rincian Komisi Sesi Kas">
          <div className="kf-panel-head">
            <div className="kf-panel-heading">
              <span className="ikon-bulat shrink-0 text-gold"><Percent size={22} aria-hidden="true" /></span>
              <div>
                <h2 className="font-serif">Rincian Komisi Sesi Kas</h2>
                <p className="text-muted-foreground">Berdasarkan pembayaran pada sesi terpilih. Koreksi komisi refund mengikuti ringkasan backend.</p>
              </div>
            </div>
          </div>
          <div className="mb-3 rounded-lg border border-gold/15 bg-background/40 p-4">
            <p className="text-sm text-muted-foreground">Komisi Akhir Sesi · Pembulatan Total 1× ke Rp1.000</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{retroReady ? rupiah(komisiSesiDenganKoreksi ?? 0) : '—'}</p>
            <p className="mt-1 text-xs text-muted-foreground">{sessionPayments.length} pembayaran tercatat · {tanggalPanjang}</p>
            {retroCommission.isSuccess && (
              <div className="mt-2 space-y-1 border-t border-gold/20 pt-2 text-xs text-gold-light">
                <p>Komisi terkumpul sebelum pembulatan: <strong>{rupiah(retroCommission.data.rawTotal)}</strong></p>
                <p>Pembulatan satu kali pada total sesi: <strong>−{rupiah(retroCommission.data.roundingReduction)}</strong></p>
                {retroTotal > 0 && <p>Koreksi komisi historis: +{rupiah(retroTotal)} dari {retroCommission.data.events} pembayaran</p>}
                {retroCommission.data.sessionRemainder > 0 && <p>Pelengkap komisi historis sebelum pembulatan: +{rupiah(retroCommission.data.sessionRemainder)}</p>}
                <p className="text-muted-foreground">Gabungan Cash, QRIS, Transfer, dan Extend dihitung menurut kejadian pembayaran yang tercatat. Pembulatan bukan per transaksi.</p>
              </div>
            )}
            {retroCommission.isPending && !isTraining && <p role="status" className="mt-2 text-xs">Memuat koreksi komisi…</p>}
            {retroCommission.isError && !isTraining && <p role="alert" className="mt-2 text-xs text-bahaya-foreground">Koreksi komisi belum dapat dibaca. Jangan gunakan nominal ini untuk pencairan sebelum sinkronisasi berhasil.</p>}
          </div>
          <div className="kf-komisi-table overflow-x-auto rounded-lg">
            <table className="w-full text-left text-sm">
              <thead className="bg-secondary text-xs text-foreground"><tr>
                <th className="px-3 py-2">Transaksi</th>
                <th className="px-3 py-2">Metode</th>
                <th className="px-3 py-2 text-right">Pembayaran</th>
                <th className="px-3 py-2 text-right">Komisi Awal</th>
                <th className="px-3 py-2 text-right">Koreksi Retro</th>
                <th className="px-3 py-2 text-right">Total Komisi</th>
              </tr></thead>
              <tbody>
                {sessionPayments.map(payment => (
                  <tr key={payment.id} className="border-t border-gold/10">
                    <td className="px-3 py-2 font-mono text-gold">{nomorTrx(payment.transaction_id)}</td>
                    <td className="px-3 py-2">{payment.method}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{rupiah(Number(payment.amount))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{rupiah(Number(payment.commission_amount ?? 0))}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-gold-light">{retroReady ? rupiah(koreksiPerPembayaran(payment.id)) : '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{retroReady ? rupiah(Number(payment.commission_amount ?? 0) + koreksiPerPembayaran(payment.id)) : '—'}</td>
                  </tr>
                ))}
                {sessionPayments.length === 0 && <tr><td colSpan={6} className="px-3 py-5 text-center text-muted-foreground">Belum ada pembayaran pada sesi ini.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Komisi Awal adalah snapshot asli saat pembayaran. Koreksi retro dicatat terpisah tanpa mengubah struk historis. Nominal per baris merupakan komisi mentah; pembulatan Rp1.000 hanya dilakukan sekali pada jumlah total komisi persentase sesi. Mode per kamar tetap mengikuti nominal tetap.</p>
        </section>
      )}
      {tab === 'Pengeluaran' && <RiwayatPengeluaranKeuangan isTraining={isTraining} />}
      {tab !== 'Komisi' && tab !== 'Pengeluaran' && (
      <div className={`kf-grille kf-focus ${tab === 'Ringkasan' ? 'kf-overview' : ''}`}>
        {(tab === 'Ringkasan' || tab === 'Sesi Kas' || tab === 'Arus Kas') && <div className="kf-colonne">
          {selectedSession && (tab === 'Ringkasan' || tab === 'Sesi Kas') && (
            <Panel judul="Sesi Kas Operasional" sub="Informasi sesi kas yang sedang berjalan." kanan={<span className="flex items-center gap-2 rounded-full border border-siap-foreground/30 bg-siap/40 px-4 py-1.5 text-sm font-semibold text-siap-foreground"><span className="h-2 w-2 rounded-full bg-siap-foreground" />{selectedSession.status}</span>}>
              <div className="kf-session-strip grid sm:grid-cols-2 lg:grid-cols-4">
                {([
                  ['Tanggal Operasional', tanggalPanjang, CalendarDays, ''],
                  ['Saldo Awal', rupiah(Number(summary['opening_cash'] ?? selectedSession.opening_cash)), Wallet, ''],
                  ['Penerimaan Sesi', rupiah(Number(summary['payments_total'] ?? 0)), ArrowDownLeft, ''],
                  ['Saldo Cash Sesi', hasExpectedCash ? rupiah(expectedCash) : 'Memuat saldo...', Coins, cashDeficit ? 'text-bahaya-foreground' : ''],
                ] as const).map(([judul, nilai, Icon, warna]) => (
                  <div key={judul} className="flex min-w-0 items-center gap-3 lg:px-4 lg:first:pl-0">
                    <span className="ikon-bulat h-10 w-10 shrink-0 text-gold"><Icon size={19} aria-hidden="true" /></span>
                    <div className="min-w-0"><p className="text-xs text-muted-foreground">{judul}</p><p className={`mt-1 text-sm font-semibold tabular-nums ${judul === 'Tanggal Operasional' ? '' : 'text-base'} ${warna}`}>{nilai}</p></div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
          {selectedSession && (tab === 'Ringkasan' || tab === 'Arus Kas') && <Panel judul="Arus Kas Operasional" sub="Pergerakan penerimaan dan pengeluaran sesi kas.">
            <KeuanganArus penerimaan={sessionPayments} pengeluaran={sessionExpenses} />
          </Panel>}
        </div>}
        {(tab === 'Setoran' || tab === 'Refund' || tab === 'Closing' || tab === 'Riwayat' || tab === 'Sesi Kas') && <div className="kf-colonne">
          {tab === 'Setoran' && (selectedSession || isOwner) && (
            <Panel judul="Setoran ke Owner" sub="Pengajuan Setoran memerlukan persetujuan Owner. Nominal saat Closing adalah alokasi kas, bukan bukti uang telah diterima.">
              {isOwner && depositAuditAlerts.length > 0 && <div role="alert" className="mb-4 rounded-xl border border-amber-500/60 bg-amber-950/30 p-4 text-sm text-amber-100">
                <strong>Pengajuan Setoran Perlu Rekonsiliasi</strong>
                {depositAuditAlerts.map(item => <p key={item.sessionId} className="mt-2 text-xs leading-relaxed">
                  Sesi {item.day} sudah FINAL: {item.count} pengajuan menunggu sebesar <b>{rupiah(item.amount)}</b>,
                  sedangkan alokasi Setor Cash pada snapshot Closing <b>{rupiah(item.plannedCash)}</b>.
                  Selisih <b>{rupiah(item.amount - item.plannedCash)}</b>. Verifikasi bukti dan permintaan yang berulang sebelum menekan Terima.
                </p>)}
                <p className="mt-2 text-xs">Ini peringatan pemeriksaan, bukan perubahan saldo, penghapusan, atau konfirmasi otomatis.</p>
              </div>}
              {selectedSession && <>{pendingDepositForSession && <p role="status" className="mb-3 rounded-md border border-gold/30 bg-gold/10 p-3 text-sm">Pengajuan Setoran {rupiah(Number(pendingDepositForSession.amount))} masih MENUNGGU PERSETUJUAN Owner. Tidak dapat mengajukan setoran lain pada sesi ini.</p>}{deposits.error && <p role="alert">Status Setoran gagal dimuat. Pengajuan dinonaktifkan demi keamanan.</p>}<div className="grid gap-3 sm:grid-cols-2">
                <label className={label}><span className="mb-1.5 block">Nominal Setoran</span><RpInput value={depositAmount} onChange={setDepositAmount} /></label>
                <label className={label}><span className="mb-1.5 block">Metode Setoran</span><select value={depositMethod} onChange={(e) => setDepositMethod(e.target.value)} className={input}><option value="Transfer">Transfer Bank</option><option value="CASH">Cash</option></select></label>
                {depositMethod === 'Transfer' && !banks.rows.some((bank) => bank.active) && <p role="alert" className="sm:col-span-2 text-xs text-bahaya-foreground">Belum ada rekening Owner aktif. Setoran Transfer belum dapat diajukan; aktifkan rekening melalui Pengaturan Keuangan terlebih dahulu.</p>}
                 {depositMethod === 'Transfer' && banks.rows.some((bank) => bank.active) && <label className={`${label} sm:col-span-2`}><span className="mb-1.5 block">Rekening Tujuan</span><select value={depositBankId} onChange={(e) => setDepositBankId(e.target.value)} className={input}><option value="">Rekening Owner</option>{banks.rows.filter((bank) => bank.active).map((bank) => <option key={bank.id} value={bank.id}>{bank.bank_name} · {bank.account_number}</option>)}</select></label>}
                <label className={`${label} sm:col-span-2`}><span className="mb-1.5 block">Referensi Transfer (Opsional)</span><input value={depositProof} onChange={(e) => setDepositProof(e.target.value)} className={input} placeholder="Contoh: TRF123456789" /></label>
              </div>
              <Button className="mt-4 w-full gap-2" disabled={busy || depositInFlight.current || deposits.loading || Boolean(deposits.error) || Boolean(pendingDepositForSession) || (depositMethod === 'Transfer' && !banks.rows.some((bank) => bank.active))} onClick={() => void submitDeposit()}><Send size={16} aria-hidden="true" />Ajukan Setoran</Button></>}
              {isOwner && deposits.rows.some((deposit) => deposit.status === 'MENUNGGU_KONFIRMASI_OWNER') && (
                <div className="mt-5 border-t border-gold/15 pt-4">
                  <p className="mb-3 text-xs text-muted-foreground">Setoran menunggu konfirmasi Owner</p>
                  <ul className="space-y-2">{deposits.rows.filter((deposit) => deposit.status === 'MENUNGGU_KONFIRMASI_OWNER').map((deposit) => <li key={deposit.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-secondary px-3 py-2 text-sm"><span>{deposit.method} · {rupiah(Number(deposit.amount))}</span><span className="flex gap-2"><Button size="sm" disabled={busy} onClick={() => void decideDeposit(deposit.id, 'DITERIMA')}>Terima</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => void decideDeposit(deposit.id, 'DITOLAK')}>Tolak</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => void decideDeposit(deposit.id, 'BELUM_DITERIMA')}>Belum diterima</Button></span></li>)}</ul>
                </div>
              )}
            </Panel>
          )}
          {tab === 'Setoran' && <RiwayatSetoranKeuangan
            deposits={deposits.rows} sessions={sessions.rows} employees={employees.rows}
            loading={deposits.loading} error={deposits.error}
            refresh={deposits.refresh} isOwner={isOwner}
          />}
          {tab === 'Setoran' && handoffs.rows.filter((handoff) => handoff.status === 'MENUNGGU_HITUNG').length > 0 && <Panel judul="Serah terima DI LACI"><ul className="space-y-3">{handoffs.rows.filter((handoff) => handoff.status === 'MENUNGGU_HITUNG').map((handoff) => <li key={handoff.id} className="rounded-md bg-secondary p-3 text-sm"><p>Ekspektasi: {rupiah(Number(handoff.expected_amount))}</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><RupiahInput value={handoffActual} onChange={setHandoffActual} min="0" className={input} placeholder="Hitungan aktual" /><input value={handoffReason} onChange={(e) => setHandoffReason(e.target.value)} className={input} placeholder="Alasan selisih bila ada" /><Button disabled={busy} onClick={() => void confirmHandoff(handoff.id)}>Konfirmasi</Button></div></li>)}</ul></Panel>}
          {tab === 'Refund' && isOwner && (
            <Panel judul="Refund Tamu" sub="Catat pengembalian dana kepada tamu (atas persetujuan owner).">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={label}><span className="mb-1.5 block">Pilih Transaksi Check-in / Selesai</span><select value={refundTransactionId} onChange={(e) => setRefundTransactionId(e.target.value)} className={input}><option value="">Pilih transaksi</option>{transactions.rows.filter((transaction) => canRefundTransactionStatus(transaction.status)).map((transaction) => <option key={transaction.id} value={transaction.id}>{nomorDenganArsip(transaction)}</option>)}</select></label>
                <label className={label}><span className="mb-1.5 block">Nominal Refund</span><RpInput value={refundAmount} onChange={setRefundAmount} /></label>
                <label className={label}><span className="mb-1.5 block">Sumber Dana</span><select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)} className={input}><option value="CASH">Cash</option><option value="QRIS">QRIS</option><option value="Transfer">Transfer</option></select></label>
                <label className={label}><span className="mb-1.5 block">Alasan Refund</span><input value={refundReason} onChange={(e) => setRefundReason(e.target.value)} className={input} placeholder="Contoh: Koreksi transaksi setelah Check-in" /></label>
                <details className="sm:col-span-2"><summary>Asal Dana &amp; Sesi Sumber</summary><div className="grid gap-3 sm:grid-cols-2"><label className={label}><span className="mb-1.5 block">Asal Dana</span><select value={refundSourceType} onChange={(e) => setRefundSourceType(e.target.value)} className={input}><option value="OWNER_FUNDS">Dana Owner</option><option value="SHIFT_CASH">Kas sesi</option><option value="DRAWER">Laci</option></select></label>
                {refundSourceType !== 'OWNER_FUNDS' && <label className={label}><span className="mb-1.5 block">Sesi Sumber</span><select value={refundSourceSessionId} onChange={(e) => setRefundSourceSessionId(e.target.value)} className={input}><option value="">Pilih sesi sumber</option>{sessions.rows.filter((session) => canSourceRefundFromSession(session.status)).map((session) => <option key={session.id} value={session.id}>{session.operational_date} · {nama(session.opened_by)}</option>)}</select></label>}
</div></details>
              </div>
              <Button className="mt-4 w-full gap-2" disabled={!isOwner || busy || !refundTransactionId || !(angka(refundAmount) > 0) || !refundReason.trim()} onClick={() => void refund()}><RotateCcw size={16} aria-hidden="true" />Catat Refund</Button>
            </Panel>
          )}
          {tab === 'Refund' && isOwner && <Panel judul="Riwayat Refund Owner" sub="Seluruh sumber dana sesuai hak akses, termasuk Dana Owner tanpa sesi. Tidak mengubah saldo atau snapshot sesi lama.">
            <div className="mb-3 flex gap-2"><Button variant="outline" disabled={ownerRefundHistory.isFetching} onClick={() => void ownerRefundHistory.refetch()}>Muat ulang Refund</Button></div>
            {ownerRefundHistory.isPending ? <p role="status">Memuat riwayat Refund…</p> : ownerRefundHistory.error ? <p role="alert">Riwayat Refund belum dapat dimuat. Coba muat ulang.</p> : <><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th>Waktu WIB</th><th>Transaksi</th><th>Nominal</th><th>Sumber</th><th>Alasan</th></tr></thead><tbody>{ownerRefundHistory.data?.rows.map(row => <tr key={row.id} className="border-t border-gold/10"><td className="px-2 py-2">{new Date(row.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}</td><td><button type="button" className="text-gold underline" onClick={() => setDetailTrx(row.transaction_id)}>{nomorTrx(row.transaction_id)}</button></td><td>{rupiah(Number(row.amount))} · {row.refund_method}</td><td>{row.source_type === 'OWNER_FUNDS' ? 'Dana Owner' : row.source_type}</td><td>{row.reason}</td></tr>)}</tbody></table></div>{!ownerRefundHistory.data?.rows.length && <p>Belum ada Refund tercatat.</p>}<div className="mt-3 flex items-center gap-3"><Button variant="outline" disabled={refundPage === 0 || ownerRefundHistory.isFetching} onClick={() => setRefundPage(page => page - 1)}>Refund sebelumnya</Button><span>Halaman {refundPage + 1}</span><Button variant="outline" disabled={!ownerRefundHistory.data?.hasNext || ownerRefundHistory.isFetching} onClick={() => setRefundPage(page => page + 1)}>Refund berikutnya</Button></div></>}
          </Panel>}
          {tab === 'Closing' && selectedSession && (
            <section className="kf-panel" data-panel="closing" id="keuangan-closing">
              <div className="kf-closing-summary kf-closing-summary-detailed">
                <div className="kf-panel-heading"><span className="ikon-bulat shrink-0 text-gold"><Layers size={23} /></span><div><h2 className="font-serif">Closing Sesi Kas</h2><p className="mt-1">Input hasil perhitungan kas di akhir sesi.</p></div></div>
                <div><p>Penerimaan Cash</p><strong className="tabular-nums">{rupiah(totalCash)}</strong><small className="text-xs text-muted-foreground">{closingLedgerReady ? closingLedger.cash.count + ' pembayaran' : 'Memuat jumlah…'}</small></div>
                <div><p>Penerimaan QRIS</p><strong className="tabular-nums">{rupiah(totalQris)}</strong><small className="text-xs text-muted-foreground">{closingLedgerReady ? closingLedger.qris.count + ' pembayaran' : 'Memuat jumlah…'}</small></div>
                <div><p>Penerimaan Transfer</p><strong className="tabular-nums">{rupiah(totalTransfer)}</strong><small className="text-xs text-muted-foreground">{closingLedgerReady ? closingLedger.transfer.count + ' pembayaran' : 'Memuat jumlah…'}</small></div>
                <div><p>Total Pengeluaran</p><strong className="tabular-nums">{closingLedgerReady ? rupiah(closingLedger.pengeluaran.amount) : '—'}</strong><small className="text-xs text-muted-foreground">{closingLedgerReady ? closingLedger.pengeluaran.count + ' pengeluaran' : 'Memuat jumlah…'}</small></div>
                <Button type="button" variant="outline" disabled={closingRefreshing || busy} onClick={() => void refreshClosingReadOnly()}>{closingRefreshing ? 'Memperbarui…' : 'Perbarui Angka'}</Button>
              </div>
              <div className="kf-closing-form">
              {canCloseOthers && <select aria-label="Sesi kas yang ditangani" value={selectedSession.id} onChange={(e) => selectAssistedSession(e.target.value)} className={`${input} mb-4`}>{sessions.rows.filter((session) => session.status === 'OPEN').map((session) => <option key={session.id} value={session.id}>{session.operational_date} · {nama(session.opened_by)}</option>)}</select>}
              <div data-closing-ledger-breakdown className="mb-4 rounded-xl border border-gold/25 bg-gold/5 px-4 py-3">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-gold-light">Rincian Penerimaan & Pengeluaran Sesi</h3>
                  <span className="text-xs text-muted-foreground">{closingLedgerReady
                    ? closingLedger.pembayaran + ' pembayaran dari ' + closingLedger.transaksiUnik + ' transaksi · ' + closingLedger.pengeluaran.count + ' pengeluaran'
                    : 'Memuat catatan sesi…'}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-left text-sm">
                    <thead><tr className="border-b border-gold/20 text-xs text-muted-foreground">
                      <th className="pb-2 pr-3">Komponen</th><th className="pb-2 pr-3 text-right">Jumlah Catatan</th><th className="pb-2 text-right">Nominal</th>
                    </tr></thead>
                    <tbody className="tabular-nums">
                      {([
                        ['Cash', closingLedger.cash.count, closingLedger.cash.amount, 'pembayaran'],
                        ['QRIS', closingLedger.qris.count, closingLedger.qris.amount, 'pembayaran'],
                        ['Transfer', closingLedger.transfer.count, closingLedger.transfer.amount, 'pembayaran'],
                        ['Pengeluaran Cash', closingLedger.pengeluaran.cash.count, closingLedger.pengeluaran.cash.amount, 'pengeluaran'],
                        ['Pengeluaran QRIS', closingLedger.pengeluaran.qris.count, closingLedger.pengeluaran.qris.amount, 'pengeluaran'],
                        ['Pengeluaran Transfer', closingLedger.pengeluaran.transfer.count, closingLedger.pengeluaran.transfer.amount, 'pengeluaran'],
                      ] as const).map(([label, count, amount, unit]) => (
                        <tr key={label} className="border-b border-gold/10">
                          <td className="py-2 pr-3">{label}</td>
                          <td className="py-2 pr-3 text-right">{closingLedgerReady ? String(count) + ' ' + unit : '—'}</td>
                          <td className="py-2 text-right font-semibold">{closingLedgerReady ? rupiah(amount) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {closingLedgerReady && Object.keys(closingLedger.pengeluaran.byCategory).length > 0 && (
                  <div className="mt-3 border-t border-gold/20 pt-3">
                    <p className="mb-2 text-xs font-semibold text-gold-light">Rincian kategori pengeluaran (sudah termasuk dalam total di atas)</p>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(closingLedger.pengeluaran.byCategory).map(([category, row]) => (
                        <span key={category} className="rounded-lg border border-gold/20 bg-background/45 px-3 py-2 text-xs">{category}: <strong>{row.count} catatan · {rupiah(row.amount)}</strong></span>
                      ))}
                    </div>
                  </div>
                )}
                <p className="mt-3 text-xs text-muted-foreground">Dihitung dari catatan pembayaran dan pengeluaran sesi kas ini, bukan jumlah tamu atau kamar. Pembayaran gabungan dapat menghasilkan lebih dari satu catatan pembayaran per transaksi. Tidak termasuk pembayaran komisi yang belum dicatat sebagai pengeluaran.</p>
                {closingLedgerMismatch && <p role="alert" className="mt-2 text-xs font-semibold text-red-300">Jumlah ledger berbeda dari ringkasan resmi. Klik Perbarui Angka dan periksa kembali sebelum menghitung Cash fisik atau melakukan Final Closing.</p>}
                {(payments.error || expenses.error) && <p role="alert" className="mt-2 text-xs font-semibold text-red-300">Data pembayaran/pengeluaran belum dapat dibaca lengkap. Jangan gunakan jumlah ini sebelum dimuat ulang.</p>}
              </div>
              <label id="closing-reason-field" className={label}><span className="mb-1.5 block">Selisih / Catatan</span><input value={closingReason} onChange={(e) => setClosingReason(e.target.value)} className={input} placeholder="Contoh: Sesuai, tidak ada selisih" /></label>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className={label}><span className="mb-1.5 block">Saldo Cash setelah Pengeluaran Tercatat</span><RpInput value={hasExpectedCash ? String(expectedCash) : ''} readOnly /></label>
                <label id="closing-physical-field" className={label}><span className="mb-1.5 block">Uang Fisik Setelah Pembayaran Komisi (wajib)</span><RpInput value={physicalCashCount} onChange={setPhysicalCashCount} /></label>
                <div className="text-xs text-muted-foreground"><span className="mb-1.5 block">Selisih Hitung Fisik</span><strong className="block pt-2 text-sm">{expectedCash !== null && /^\d+$/.test(physicalCashCount.trim()) ? rupiah(Number(physicalCashCount) - expectedCash) : 'Belum dihitung'}</strong></div>
              </div>
              <div className="mt-4 rounded-xl border border-gold/30 bg-gold/5 p-4" data-closing-commission-breakdown>
                <h3 className="mb-3 font-semibold text-gold-light">Perhitungan Cash & Komisi Saat Closing</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between gap-3"><span>Saldo Cash sebelum komisi</span><strong>{commissionCashBeforePayout !== null ? rupiah(commissionCashBeforePayout) : '—'}</strong></div>
                  <div className="flex justify-between gap-3"><span>Komisi resmi sesi (pembulatan 1×)</span><strong>{commissionDue !== null ? rupiah(commissionDue) : 'Belum tersedia'}</strong></div>
                  <div className="flex justify-between gap-3"><span>Komisi sudah dibayar & dicatat Cash</span><strong className="text-gold-light">{!expenses.loading && !expenses.error ? rupiah(commissionPaidCash) : 'Belum terverifikasi'}</strong></div>
                  <div className="flex justify-between gap-3"><span>Komisi belum dibayar</span><strong>{commissionRemaining !== null ? rupiah(commissionRemaining) : '—'}</strong></div>
                  <div className="flex justify-between gap-3 border-t border-gold/20 pt-2"><strong>Cash bersih setelah komisi dibayar</strong><strong>{expectedCash !== null && commissionRemaining !== null ? rupiah(expectedCash - commissionRemaining) : '—'}</strong></div>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">Komisi baru mengurangi saldo resmi setelah uang benar-benar diserahkan dan tercatat sebagai Pengeluaran KOMISI, bukan sekadar ketika dihitung. Karyawan wajib menghitung Cash fisik setelah pembayaran.</p>
                {commissionDue !== null && commissionDue > 0 && commissionRemaining !== null && commissionRemaining > 0 && <>
                  <p className="mt-3 text-sm">Penerima: {commissionRecipientIds.length === 1 ? nama(commissionRecipientIds[0]) : 'Perlu verifikasi Owner'}</p>
                  <Button type="button" className="mt-2 w-full" disabled={busy || commissionPayoutInFlight.current || expenses.loading || Boolean(expenses.error) || ambiguousCommissionExpenses || commissionPayoutRows.length > 0 || commissionRecipientIds.length !== 1 || expectedCash === null || commissionDue > expectedCash} onClick={() => void payCommissionCash()}>Konfirmasi Pembayaran Komisi Cash</Button>
                </>}
                {ambiguousCommissionExpenses && <p role="alert" className="mt-3 text-xs text-bahaya-foreground">Ada pengeluaran lain yang menyebut komisi. Rekonsiliasi Owner diperlukan untuk menghindari pengurangan ganda.</p>}
                {!commissionPayoutComplete && <p role="status" className="mt-3 text-xs text-bahaya-foreground">Final Closing belum dapat dilakukan sampai komisi dicatat dan rekonsiliasi selesai.</p>}
              </div>
              {!countedClosingReady && <p role="status" className="mt-3 text-xs text-bahaya-foreground">Closing sementara dinonaktifkan sampai backend mendukung hitung kas fisik. Data sesi tidak berubah.</p>}
              {cashDeficit && <p className="mt-3 text-xs text-bahaya-foreground">Saldo minus tetap dicatat sesuai nilai aslinya. Uang fisik dan alokasi Cash wajib nol, tanpa talangan pribadi; SETOR TRANSFER tetap mengikuti penerimaan transfer.</p>}
              <div id="closing-allocation-field" className="mt-3 rounded-md border border-gold/20 bg-gold/5 px-3 py-3 text-xs text-muted-foreground">
                <p className="mb-1 font-semibold text-gold-light">Alokasi Closing — wajib diisi sesuai uang fisik</p>
                <p className="mb-3 text-[11px]">Isi Setor Cash, Setor Transfer, Di Laci, atau Dibawa berdasarkan keputusan petugas. Total alokasi kas harus sama dengan uang fisik yang benar-benar dihitung.</p>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className={label}><span className="mb-1.5 block">Setor Cash</span><RpInput disabled={cashDeficit} value={setorCash} onChange={setSetorCash} /></label>
                  <label className={label}><span className="mb-1.5 block">Setor Transfer</span><RpInput value={setorTransfer} onChange={setSetorTransfer} /></label>
                  <label className={label}><span className="mb-1.5 block">Di laci</span><RpInput disabled={cashDeficit} value={diLaci} onChange={setDiLaci} /></label>
                  <label className={label}><span className="mb-1.5 block">Dibawa</span><RpInput disabled={cashDeficit} value={dibawa} onChange={setDibawa} /></label>
                </div>
                {angka(diLaci) > 0 && <select value={recipientUserId} onChange={(e) => setRecipientUserId(e.target.value)} className={`${input} mt-3`}><option value="">Pilih penerima DI LACI</option>{employees.rows.filter((employee) => employee.active).map((employee) => <option key={employee.user_id} value={employee.user_id}>{employee.name}</option>)}</select>}
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-[1.3fr_1fr] md:items-stretch">
                <div className="rounded-lg border border-gold/15 bg-background/40 p-4"><p className="text-sm text-muted-foreground">Total Penerimaan</p><p className="mt-1 text-2xl font-semibold tabular-nums">{rupiah(Number(summary['payments_total'] ?? 0))}</p></div>
                <div className="md:border-l md:border-gold/15 md:pl-4">
                  <p className="text-xs text-muted-foreground">Penerimaan Cash adalah pembayaran bruto, bukan hasil hitung uang fisik. Saldo Cash sesudah pengeluaran Komisi resmi tercatat: {hasExpectedCash ? rupiah(expectedCash) : 'belum tersedia'}. Petugas wajib menghitung uang fisik dan mengisi alokasi dengan jumlah yang sama. Selisih memerlukan alasan; Closing FINAL tidak dapat diubah.</p>
                  <p className="mt-3 text-xs text-gold-light">Isi uang fisik dan alokasi terlebih dahulu. Tombol ini akan memeriksa isian, menampilkan alasan bila belum valid, lalu meminta konfirmasi sebelum menutup sesi.</p>
                  {closingInlineError && <p id="closing-inline-error" role="alert" aria-live="assertive" className="mt-3 rounded-lg border border-red-500/50 bg-red-950/60 px-3 py-2.5 text-sm font-semibold text-red-100">{closingInlineError}</p>}
                  {!isTraining && <Button className="mt-3 w-full gap-2" disabled={busy} onClick={() => void closeSession()}><Check size={16} aria-hidden="true" />{busy ? 'Memproses Closing…' : 'Periksa & Finalkan Closing'}</Button>}
                </div>
              </div>
              </div>
            </section>
          )}
          {selectedSession && tab === 'Riwayat' && (
            <Panel judul="Aktivitas Keuangan" sub="Riwayat transaksi keuangan terbaru." kanan={
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative block"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input value={expenseSearch} onChange={(e) => setExpenseSearch(e.target.value)} className="h-10 w-64 max-w-full rounded-md border border-input bg-background/60 pl-9 pr-3 text-xs" placeholder="Cari transaksi, keterangan, atau nominal..." /></label>
                <Button variant="outline" className="h-10 gap-2" onClick={() => setFilterBuka((v) => !v)}><SlidersHorizontal size={15} aria-hidden="true" />Filter</Button>
              </div>
            }>
              {filterBuka && <div className="mb-3 flex flex-wrap gap-2">{(['', 'Penerimaan', 'Setoran', 'Pengeluaran', 'Refund'] as const).map((jenis) => <Button variant="outline" size="sm" key={jenis || 'semua'} type="button" onClick={() => setFilterJenis(jenis)} className={`rounded-full border px-3 py-1 text-xs ${filterJenis === jenis ? 'border-gold bg-gold/15 text-gold' : 'border-gold/15 text-muted-foreground'}`}>{jenis || 'Semua'}</Button>)}</div>}
              <div className="max-h-96 overflow-auto rounded-md border border-gold/15">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="bg-secondary text-[11px] uppercase tracking-wider text-gold"><tr><th className="px-3 py-3 font-semibold">Tanggal / Waktu</th><th className="px-3 py-3 font-semibold">Jenis</th><th className="px-3 py-3 font-semibold">Keterangan</th><th className="px-3 py-3 font-semibold">Metode</th><th className="px-3 py-3 font-semibold">Nominal</th><th className="px-3 py-3 font-semibold">Petugas</th></tr></thead>
                  <tbody>
                    {aktivitas.map((row) => (
                      <tr key={row.id} className="border-t border-gold/10">
                        <td className="whitespace-nowrap px-3 py-2.5 text-xs">{new Date(row.waktu).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                        <td className="px-3 py-2.5"><span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${warnaJenis[row.jenis]}`}>{row.jenis}</span></td>
                        <td className="max-w-64 px-3 py-2.5 text-xs">{row.transactionId
                          ? <button type="button" className="line-clamp-2 break-words text-left underline-offset-2 hover:underline" onClick={() => setDetailTrx(row.transactionId ?? null)}><NomorTeks teks={row.ket} /></button>
                          : <span className="line-clamp-2 break-words"><NomorTeks teks={row.ket} /></span>}</td>
                        <td className="px-3 py-2.5 text-xs">{row.metode}</td>
                        <td className={`whitespace-nowrap px-3 py-2.5 text-xs font-semibold tabular-nums ${row.jenis === 'Penerimaan' ? 'text-siap-foreground' : row.jenis === 'Setoran' ? 'text-foreground' : 'text-bahaya-foreground'}`}>{rupiah(row.nominal)}</td>
                        <td className="px-3 py-2.5 text-xs">{row.petugas}</td>
                      </tr>
                    ))}
                    {aktivitas.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-muted-foreground">Belum ada aktivitas keuangan pada sesi ini.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
          {tab === 'Sesi Kas' && sessions.rows.some(session => session.status === 'FINAL') && (
            <Panel judul="Riwayat Closing" sub="Arsip sesi yang sudah FINAL. Tanggal operasional sesi tidak selalu sama dengan satu tanggal pembayaran.">
              <div className="overflow-x-auto rounded-xl border border-gold/20">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="bg-gold/10 text-xs text-gold-light"><tr>
                    <th className="px-3 py-3">Tanggal Sesi</th><th className="px-3 py-3">Waktu FINAL (WIB)</th>
                    <th className="px-3 py-3 text-right">Cash Diharapkan</th><th className="px-3 py-3 text-right">Komisi Cash Tercatat</th><th className="px-3 py-3 text-right">Cash Fisik Tercatat</th>
                    <th className="px-3 py-3 text-right">Alokasi Setor Cash</th>
                    <th className="px-3 py-3 text-right">Setoran Diterima Owner</th>
                    <th className="px-3 py-3 text-right">Selisih Cash</th><th className="px-3 py-3">Status</th>
                  </tr></thead>
                  <tbody>{sessions.rows.filter(session => session.status === 'FINAL')
                    .sort((a,b) => new Date(b.closed_at ?? 0).getTime() - new Date(a.closed_at ?? 0).getTime())
                    .slice(0, 15).map(session => {
                      const snapshot = session.closing_snapshot && typeof session.closing_snapshot === 'object' &&
                        !Array.isArray(session.closing_snapshot) ? session.closing_snapshot as Record<string, unknown> : null;
                      const amount = (key: string) => {
                        const value = snapshot?.[key];
                        return value === null || value === undefined || !Number.isFinite(Number(value)) ? '—' : rupiah(Number(value));
                      };
                      return <tr key={session.id} className="border-t border-gold/10">
                        <td className="whitespace-nowrap px-3 py-3 font-semibold">{session.operational_date}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs">{session.closed_at ? new Date(session.closed_at).toLocaleString('id-ID', {timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'}) + ' WIB' : '—'}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{amount('expected_cash')}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{expenses.error || expenses.loading ? '—' : (() => {
                          const paid = expenses.rows.filter(e => e.session_id === session.id && e.method === 'CASH' && e.category.trim().toUpperCase() === 'KOMISI');
                          return paid.length ? rupiah(paid.reduce((sum,e) => sum + Number(e.amount), 0)) : 'Belum tercatat';
                        })()}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{amount('physical_cash_count')}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{amount('setor_cash')}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{deposits.error || deposits.loading ? 'Belum terverifikasi' : rupiah(deposits.rows
                          .filter(d => d.session_id === session.id && d.status === 'DITERIMA' && d.method === 'CASH')
                          .reduce((sum,d) => sum + Number(d.amount), 0))}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{amount('cash_difference')}</td>
                        <td className="px-3 py-3 text-siap-foreground">FINAL</td>
                      </tr>;
                    })}</tbody>
                </table>
              </div>
            </Panel>
          )}
          {selectedSession && tab === 'Sesi Kas' && (
            <Panel judul="Ringkasan Hari Ini" kanan={<span className="text-sm text-muted-foreground">{tanggalPanjang}</span>}>
              <ul className="divide-y divide-gold/10 rounded-lg border border-gold/15 bg-background/40 text-sm">
                {([
                  ['Total Penerimaan', Number(summary['payments_total'] ?? 0), sessionPayments.length, ArrowDownLeft, 'text-siap-foreground', 'text-foreground', 'pembayaran'],
                  ['Pengeluaran', Number(summary['expenses'] ?? 0), sessionExpenses.length, ArrowUpRight, 'text-bahaya-foreground', 'text-foreground', 'pengeluaran'],
                  ['Refund', Number(summary['refunds'] ?? 0), sessionRefunds.length, RotateCcw, 'text-bahaya-foreground', 'text-foreground', 'refund'],
                  ['Setoran (Terkonfirmasi)', total(confirmedDeposits), confirmedDeposits.length, BadgeCheck, 'text-gold', 'text-foreground', 'setoran'],
                  ['Setoran (Menunggu)', total(waitingDeposits), waitingDeposits.length, Clock, 'text-gold', 'text-gold', 'setoran'],
                ] as const).map(([judul, nilai, jumlah, Icon, warnaIkon, warnaNilai, satuan]) => (
                  <li key={judul} className="grid grid-cols-[20px_1fr_auto_auto] items-center gap-3 px-3 py-2.5">
                    <Icon size={16} className={warnaIkon} aria-hidden="true" />
                    <span>{judul}</span>
                    <span className={`font-semibold tabular-nums ${warnaNilai}`}>{rupiah(nilai)}</span>
                    <span className="w-20 text-right text-xs text-muted-foreground">{jumlah} {satuan}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>}
      </div>
      )}
      </div>
      {depositPopup && <div role="presentation" className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="deposit-popup-title" className="w-full max-w-md rounded-xl border border-gold/40 bg-background p-6 shadow-2xl">
          <BadgeCheck className="mb-3 text-gold" size={32} aria-hidden="true" />
          <h2 id="deposit-popup-title" className="mb-2 text-lg font-semibold">{depositPopup.title}</h2>
          <p className="mb-5 text-sm text-muted-foreground">{depositPopup.body}</p>
          <Button className="w-full" onClick={() => {
            setDepositPopup(null);
          }}>Mengerti</Button>
        </section>
      </div>}
      {detailTrx && <DetailTransaksi key={detailTrx} transactionId={detailTrx} onClose={() => setDetailTrx(null)} />}
    </Kerangka>
  );
}

function RpInput({ value, onChange, readOnly, disabled }: { value: string; onChange?: (value: string) => void; readOnly?: boolean; disabled?: boolean }) {
  return (
    <span className="kf-rp flex h-11 min-w-0 overflow-hidden rounded-md border border-input bg-background/60 text-sm">
      <span className="flex items-center border-r border-input px-3 text-muted-foreground">Rp</span>
      <RupiahInput value={value} onChange={onChange} readOnly={readOnly} disabled={disabled} min="0" className="min-w-0 flex-1 bg-transparent px-3 text-foreground outline-none" />
    </span>
  );
}
