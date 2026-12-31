import { PremiumSelect } from '@/components/premium-select';
import { rpc } from "@/lib/data-live";
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Wallet, Banknote, QrCode, Landmark, Percent, RotateCcw, ArrowUpRight, ArrowDownLeft, ClipboardCheck, CalendarDays, ReceiptText, Coins, Check, Search, SlidersHorizontal, Send, BadgeCheck, Clock, Upload, Info, ChartNoAxesCombined, ChevronRight, ChevronLeft, Layers, ShieldCheck, LockKeyhole, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter } from '@/components/ui/alert-dialog';
import { Kerangka } from '@/components/kerangka';
import { RupiahInput } from '@/components/rupiah-input';
import { useTable } from '@/lib/data-live';
import { usePeran } from '@/lib/peran';
import { rupiah } from '@/lib/data-contoh';
import { meta } from '@/lib/meta';
import { useSesiKasKonteks } from '@/lib/sesi-kas';
import { KeuanganArus } from '@/components/keuangan-arus';
import {FnbFinance} from '@/components/fnb-finance';
import { KeuanganRingkasanGrafik } from '@/components/keuangan-ringkasan-grafik';
import { RiwayatPengeluaranKeuangan } from '@/components/riwayat-pengeluaran-keuangan';
import { RiwayatSetoranKeuangan } from '@/components/riwayat-setoran-keuangan';
import { OwnerDepositApprovalDialog, type DepositDecision } from '@/components/owner-deposit-approval-dialog';
import { DetailTransaksi } from '@/components/detail-transaksi';
import { supabase } from '@/integrations/supabase/client';
import { nomorDenganArsip } from '@/lib/demo-archive';
import { canRefundTransactionStatus, canSourceRefundFromSession } from '@/lib/finance-refund-eligibility';
import { parseClosingAutoPreview } from '@/lib/finance-auto-closing';
import { closingCommissionFigures, useFinalClosingCommission } from '@/lib/finance-closing-commission-history';
import { closingCarryLineage, ownerDepositStatusText } from '@/lib/finance-closing-carry-lineage';
import { calculateClosingAllocation, type ClosingAllocationPriority, type ClosingRemittanceMethod } from '@/lib/finance-closing-allocation';
import { canRequestLegacyRemittance, legacyRemittanceErrorMessage } from '@/lib/finance-legacy-remittance-ui';
import { HeaderDetail, BagianDetail } from '@/components/detail-premium';
import '@/components/keuangan.css';
import '@/components/keuangan-tim-akses.css';
import '@/components/keuangan-sesi-setoran-layout.css';

const POLA_NOMOR = /(BTRD[A-Z]*-\d+)/;

function NomorTeks({ teks }: { teks: string }) {
  return <>{teks.split(POLA_NOMOR).map((bagian, i) => (i % 2 ? <span key={i} className="font-mono text-gold">{bagian}</span> : <span key={i}>{bagian}</span>))}</>;
}

const VIEWS = ['Ringkasan', 'Sesi Kas', 'Pengeluaran', 'Setoran', 'Refund', 'Komisi', 'Kinerja Karyawan', 'Arus Kas', 'Riwayat', 'Closing'] as const;
type KeuanganView = typeof VIEWS[number];
type ClosingAllocationDetails = {
  sessionId: string;
  operationalDate: string;
  fingerprint: string;
  requiredCash: number;
  priority: ClosingAllocationPriority;
  firstAmount: string;
  method: ClosingRemittanceMethod;
  idempotencyKey: string;
};
type ClosingConfirmDetails = {
  sessionId: string;
  operationalDate: string;
  wajibSetorCash: number;
  commissionDue: number;
  transfer: number;
  fingerprint: string;
};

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
  'Setoran ke Owner': Upload, 'Serah terima DI LACI': Wallet, 'Refund Tamu': RotateCcw, 'Ringkasan Hari Ini': Clock, 'Status Setoran Sesi': BadgeCheck,
  'Arus Kas Operasional': ChartNoAxesCombined, 'Riwayat Closing': ClipboardCheck,
};
const panelKeys: Record<string, string> = { 'Sesi Kas Operasional': 'sesi', 'Closing Sesi Kas': 'closing', 'Aktivitas Keuangan': 'aktivitas', 'Setoran ke Owner': 'setoran', 'Refund Tamu': 'refund', 'Ringkasan Hari Ini': 'ringkasan', 'Status Setoran Sesi': 'ringkasan', 'Serah terima DI LACI': 'handoff', 'Arus Kas Operasional': 'arus' };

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
  // Legacy subsection URLs remain valid, with the parent tab selected.
  const tabUtama = tab === 'Setoran' ? 'Sesi Kas' : tab === 'Arus Kas' ? 'Riwayat' : tab;
  useEffect(() => { if(tab === 'Kinerja Karyawan') void navigate({to:'/kinerja-karyawan',replace:true}); },[tab,navigate]);
  const pilihTab = (view: KeuanganView) => {
    void navigate({ search: { view } });
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const { posisiKode, training } = usePeran();
  const isTraining = training.is_training;
  const isOwner = posisiKode === 'owner' && !isTraining;
  const canRequestClosingDeposit = canRequestLegacyRemittance(posisiKode, isTraining);
  const canCloseOthers = !isTraining && (isOwner || posisiKode === 'supervisor');
  const { activeSession: selectedSession, ownSession, needsAssistedContext, selectAssistedSession, refreshSessions, pastMidnight } = useSesiKasKonteks();
  const activeSession = isTraining ? selectedSession : ownSession;
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  // Views are URL-addressable; switching sections changes the displayed
  // module rather than scrolling around one tall mixed finance page.
  const [closingInlineError, setClosingInlineError] = useState('');
  const [closingConfirm, setClosingConfirm] = useState<ClosingConfirmDetails | null>(null);
  const [closingConfirmError, setClosingConfirmError] = useState('');
  const [allocationDialog, setAllocationDialog] = useState<ClosingAllocationDetails | null>(null);
  const [allocationError, setAllocationError] = useState('');
  const closingConfirmInFlight = useRef(false);
  // The midnight rule opens the *dedicated* Closing view; it does not jump
  // around mixed panels and never submits/finalizes physical money for staff.
  useEffect(() => {
    if (!selectedSession || !pastMidnight || isTraining || tab === 'Closing') return;
    void navigate({ search: { view: 'Closing' }, replace: true });
  }, [selectedSession?.id, pastMidnight, isTraining, tab, navigate]);
  const [summary, setSummary] = useState<Summary>({});
  const [summarySessionId, setSummarySessionId] = useState('');
  const [openingCash, setOpeningCash] = useState('0');
  const [expenseSearch, setExpenseSearch] = useState('');
  const [filterBuka, setFilterBuka] = useState(false);
  const [filterJenis, setFilterJenis] = useState<'' | 'Penerimaan' | 'Setoran' | 'Pengeluaran' | 'Refund'>('');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositMethod, setDepositMethod] = useState('CASH');
  const [depositBankId, setDepositBankId] = useState('');
  const [depositProof, setDepositProof] = useState('');
  const depositInFlight = useRef(false);
  const autoDepositInFlight = useRef(false);
  const autoDepositAttempt = useRef({ sessionId: '', key: '' });
  const legacyDepositAttempt = useRef({ signature: '', key: '' });
  const depositAttempt = useRef({ fingerprint: '', key: '' });
  const [depositPopup, setDepositPopup] = useState<{ title: string; body: string } | null>(null);
  const [ownerDepositReviewId, setOwnerDepositReviewId] = useState<string | null>(null);
  const ownerDecisionInFlight = useRef(false);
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

  const sessions = useTable('finance_cash_sessions', true, undefined, false, true);
  const closingNumbers = useTable('finance_closing_identifiers', tab === 'Riwayat' && !isTraining, undefined, false, true);
  const [closingPage, setClosingPage] = useState(0);
  const deposits = useTable('finance_deposits', true, undefined, false, true);
  const pendingDepositForSession = selectedSession
    ? deposits.rows.find(item => item.session_id === selectedSession.id && item.status === 'MENUNGGU_KONFIRMASI_OWNER')
    : undefined;
  const banks = useTable('finance_bank_accounts');
  const employees = useTable('employees');
  const handoffs = useTable('finance_drawer_handoffs');
  const expenses = useTable('finance_expenses', true, undefined, false, true);
  const transactions = useTable('transactions');
  const [detailTrx, setDetailTrx] = useState<string | null>(null);
  const [closingDetailSessionId, setClosingDetailSessionId] = useState<string | null>(null);
  const payments = useTable('payments');
  const refunds = useTable('finance_refunds', isOwner);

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
    setClosingInlineError('');
    setClosingConfirm(null);
    setClosingConfirmError('');
    setAllocationDialog(null);
    setAllocationError('');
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

  function showClosingError(error: string) {
    setClosingInlineError(error);
    window.requestAnimationFrame(() => document.getElementById('closing-inline-error')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  }

  // Step one is read-only: verify the server's current amounts and show a
  // branded confirmation dialog. Never finalize from dialog-opening click.
  async function closeSession() {
    if (!selectedSession || busy || closingConfirm || isTraining || selectedSession.status !== 'OPEN') return;
    if (!autoClosing.isSuccess) {
      showClosingError('Perhitungan Closing resmi belum tersedia. Tidak ada angka yang boleh diisi secara manual.');
      return;
    }
    const session = selectedSession;
    const { data, error } = await rpc('finance_auto_closing_preview', { _session_id: session.id });
    if (error) {
      showClosingError('Gagal memeriksa ulang perhitungan resmi: ' + error.message);
      return;
    }
    let fresh;
    try { fresh = parseClosingAutoPreview(data); }
    catch (e) {
      showClosingError(e instanceof Error ? e.message : 'Perhitungan sistem tidak dapat diverifikasi');
      return;
    }
    if (fresh.fingerprint !== autoClosing.data.fingerprint) {
      await autoClosing.refetch();
      showClosingError('Ada pembayaran atau pengeluaran yang berubah. Angka diperbarui; periksa kembali sebelum Final Closing.');
      return;
    }
    // A different session may have been selected while the preview loaded.
    if (session.id !== selectedSession.id) return;
    setClosingInlineError('');
    setClosingConfirmError('');
    setClosingConfirm({
      sessionId: session.id,
      operationalDate: session.operational_date,
      wajibSetorCash: fresh.wajib_setor_cash,
      commissionDue: fresh.commission_due,
      transfer: fresh.transfer,
      fingerprint: fresh.fingerprint,
    });
  }

  // The premium confirmation is only STEP ONE. Cash is not marked FINAL
  // until the cashier chooses a conserved Setor/Dibawa split and submits it.
  async function confirmCloseSession() {
    const details = closingConfirm;
    if (!details || busy || closingConfirmInFlight.current ||
      isTraining || !selectedSession || selectedSession.status !== 'OPEN' ||
      selectedSession.id !== details.sessionId) return;
    closingConfirmInFlight.current = true;
    setBusy(true);
    setClosingConfirmError('');
    try {
      const { data, error } = await rpc('finance_auto_closing_preview', { _session_id: details.sessionId });
      if (error) throw Error('Angka Closing tidak dapat diverifikasi: '+error.message);
      const current = parseClosingAutoPreview(data);
      if (current.fingerprint !== details.fingerprint) {
        setClosingConfirm(null);
        void autoClosing.refetch();
        showClosingError('Pembayaran atau pengeluaran berubah. Periksa nilai Wajib Setor terbaru.');
        return;
      }
      setAllocationDialog({
        sessionId: details.sessionId,
        operationalDate: details.operationalDate,
        fingerprint: details.fingerprint,
        requiredCash: details.wajibSetorCash,
        priority: 'SETOR',
        firstAmount: String(details.wajibSetorCash),
        method: 'CASH',
        idempotencyKey: crypto.randomUUID(),
      });
      setAllocationError('');
      setClosingConfirm(null);
    } catch(err) {
      setClosingConfirmError(err instanceof Error ? err.message : 'Angka Closing belum dapat diverifikasi');
    } finally {
      closingConfirmInFlight.current = false;
      setBusy(false);
    }
  }

  // The sole FINAL write. The server locks the OPEN session, recomputes
  // fingerprint and atomically records allocations + one pending Owner
  // deposit. Never consider the cash received before Owner approval.
  async function finalizeAllocatedClosing() {
    const details = allocationDialog;
    if (!details || busy || closingConfirmInFlight.current ||
      isTraining || selectedSession?.id !== details.sessionId ||
      selectedSession.status !== 'OPEN') return;
    let allocation;
    try {
      allocation = calculateClosingAllocation(
        details.requiredCash, details.priority, details.firstAmount, details.method);
      if (allocation.setor !== details.requiredCash || allocation.dibawa !== 0)
        throw Error('Seluruh Wajib Setor harus diajukan melalui Cash atau Transfer.');
    } catch(err) {
      setAllocationError(err instanceof Error ? err.message : 'Pembagian uang tidak valid');
      return;
    }
    closingConfirmInFlight.current = true;
    setBusy(true);
    setAllocationError('');
    let saved = false;
    try {
      const { data, error: previewError } = await rpc('finance_auto_closing_preview', {
        _session_id: details.sessionId,
      });
      if (previewError) throw Error('Verifikasi Closing gagal: ' + previewError.message);
      const current = parseClosingAutoPreview(data);
      if (current.fingerprint !== details.fingerprint ||
        current.wajib_setor_cash !== details.requiredCash) {
        setAllocationDialog(null);
        void autoClosing.refetch();
        showClosingError('Saldo Closing berubah. Pilih ulang Setor dan Dibawa berdasarkan angka terbaru.');
        return;
      }
      const { error: finalError } = await rpc('close_finance_cash_session_allocated', {
        _session_id: details.sessionId,
        _expected_fingerprint: details.fingerprint,
        _setor_method: allocation.method,
        _setor_amount: allocation.setor,
        _dibawa_amount: allocation.dibawa,
        _idempotency_key: details.idempotencyKey,
      });
      if (finalError) throw Error(finalError.message);
      saved = true;
      setAllocationDialog(null);
      setDepositPopup({
        title: 'Final Closing Berhasil',
        body: `Sesi ${details.operationalDate} berhasil FINAL. Permintaan Setor ${rupiah(allocation.setor)} ${allocation.setor > 0 ? 'telah dikirim ke Owner dan menunggu persetujuan' : '(tidak ada Setoran)'}; saldo Dibawa ${rupiah(allocation.dibawa)} akan menjadi saldo awal sesi kas berikutnya, bukan pendapatan baru.`,
      });
      try { await refreshFinance(); }
      catch { setMessage('Closing sudah FINAL, tetapi daftar belum dimuat ulang. Periksa Riwayat sebelum mencoba tindakan lainnya.'); }
    } catch(err) {
      setAllocationError((saved ? 'Closing berhasil tetapi data perlu diperiksa: ' : 'Closing belum berhasil: ') +
        (err instanceof Error ? err.message : 'Gangguan tidak diketahui'));
    } finally {
      closingConfirmInFlight.current = false;
      setBusy(false);
    }
  }

  /** System-mode FINAL Setoran: neither amount nor method is supplied by the
   * operator; the Cloud RPC reads the immutable Closing snapshot and inserts
   * exactly one authorized pending Cash request with server-side amount. */
  // Legacy FINAL allocation stays immutable. A request is NOT cash received:
  // Owner approval atomically removes that money from the OPEN successor.
  async function submitLegacyCarriedDeposit(sessionId: string, method: ClosingRemittanceMethod) {
    if (!canRequestClosingDeposit || busy || autoDepositInFlight.current ||
        sessions.loading || sessions.error || deposits.loading || deposits.error) return;
    const session = sessions.rows.find(row => row.id === sessionId && row.status === 'FINAL');
    const snapshot = session?.closing_snapshot;
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return;
    const j = snapshot as Record<string, unknown>;
    const owed = Number(j['wajib_setor_cash']);
    const allCarried = j['settlement_mode'] === 'SYSTEM_CALCULATED' &&
      j['allocation_mode'] === 'SETOR_DIBAWA' && Number(j['setoran_terencana']) === 0 &&
      Number(j['dibawa']) === owed && Number.isSafeInteger(owed) && owed > 0;
    const successor = sessions.rows.find(row => row.opening_source_session_id === sessionId &&
      row.status === 'OPEN' && Number(row.opening_cash) >= owed);
    if (!allCarried || !successor) {
      setMessage('Saldo dibawa sudah diproses dalam sesi berikutnya yang tidak OPEN atau nominal tidak mencukupi. Perlu pemeriksaan Owner.');
      return;
    }
    if (deposits.rows.some(d => d.session_id === sessionId &&
      ['DITERIMA','MENUNGGU_KONFIRMASI_OWNER'].includes(d.status))) {
      setMessage('Setoran sudah menunggu atau diterima Owner. Periksa riwayat sebelum mengajukan lagi.');
      return;
    }
    const signature = sessionId + ':' + method;
    if (legacyDepositAttempt.current.signature !== signature)
      legacyDepositAttempt.current = { signature, key: crypto.randomUUID() };
    autoDepositInFlight.current = true;
    setBusy(true);
    setMessage('');
    let submitted = false;
    try {
      const { error } = await rpc('request_finance_carried_deposit', {
        _session_id: sessionId, _method: method, _idempotency_key: legacyDepositAttempt.current.key,
      });
      if (error) throw error;
      submitted = true;
      setDepositPopup({
        title: 'Wajib Setor Berhasil Diajukan',
        body: `Sesi ${session.operational_date}: ${rupiah(owed)} diajukan sebagai Setor ${method === 'CASH' ? 'Cash' : 'Transfer'} dan menunggu Owner. Saldo sesi ${successor.operational_date} belum berubah sebelum uang diterima dan disetujui Owner.`,
      });
      await refreshFinance();
    } catch (err) {
      setMessage(submitted
        ? 'Pengajuan sudah terkirim, tetapi daftar belum dimuat ulang. Periksa Riwayat Setoran sebelum melakukan tindakan lain.'
        : legacyRemittanceErrorMessage(err));
    } finally {
      autoDepositInFlight.current = false;
      setBusy(false);
    }
  }

  async function submitAutoDeposit(sessionId: string) {
    if (!canRequestClosingDeposit || busy || autoDepositInFlight.current || deposits.loading || deposits.error) return;
    const session = sessions.rows.find(s => s.id === sessionId && s.status === 'FINAL');
    const snapshot = session?.closing_snapshot;
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot) ||
      (snapshot as Record<string, unknown>)['settlement_mode'] !== 'SYSTEM_CALCULATED') {
      setMessage('Sesi bukan Closing otomatis FINAL. Tidak dapat membuat Setoran.');
      return;
    }
    const amount = Number((snapshot as Record<string, unknown>)['wajib_setor_cash']);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setMessage('Nominal wajib Setor Cash tidak tersedia atau bernilai nol.');
      return;
    }
    if (deposits.rows.some(d => d.session_id === sessionId &&
      ['DITERIMA','MENUNGGU_KONFIRMASI_OWNER'].includes(d.status))) {
      setMessage('Sesi sudah memiliki pengajuan Setoran efektif. Periksa riwayat, jangan mengajukan ulang.');
      return;
    }
    if (autoDepositAttempt.current.sessionId !== sessionId)
      autoDepositAttempt.current = { sessionId, key: crypto.randomUUID() };
    autoDepositInFlight.current = true;
    setBusy(true);
    setMessage('');
    let submitted = false;
    try {
      const { error } = await rpc('create_finance_auto_deposit', {
        _session_id: sessionId,
        _idempotency_key: autoDepositAttempt.current.key,
      });
      if (error) throw Error(error.message);
      submitted = true;
      setDepositPopup({
        title: 'Pengajuan Setoran Wajib Berhasil',
        body: `Setoran Cash ${rupiah(amount)} sesuai Closing otomatis telah diajukan dan menunggu persetujuan Owner. Nominal tidak dapat diubah oleh karyawan.`,
      });
      await refreshFinance();
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Tidak diketahui';
      setMessage(submitted
        ? 'Setoran sudah dibuat, tetapi daftar belum terbarui: ' + reason
        : 'Pengajuan Setoran otomatis belum terverifikasi: ' + reason + '. Jangan membuat Setoran manual.');
    } finally {
      autoDepositInFlight.current = false;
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

  /** The Owner may decide only from the premium, read-only review dialog.
   * The server verifies the authorization, FINAL status, allocation and that
   * a pending request cannot be decided twice. This handler never edits Cash. */
  async function decideDeposit(id: string, status: DepositDecision, reason: string): Promise<{ok:boolean;error?:string}> {
    if (!isOwner || busy || ownerDecisionInFlight.current || deposits.loading || Boolean(deposits.error)) {
      return { ok:false, error:'Status Setoran belum dapat diverifikasi. Muat ulang daftar terlebih dahulu.' };
    }
    const target = deposits.rows.find(row => row.id === id);
    if (!target || target.status !== 'MENUNGGU_KONFIRMASI_OWNER' || ownerDepositReviewId !== id) {
      return { ok:false, error:'Pengajuan sudah berubah atau tidak lagi menunggu keputusan. Muat ulang daftar.' };
    }
    ownerDecisionInFlight.current = true;
    setBusy(true);
    try {
      const { error } = await rpc('decide_finance_deposit', {
        _deposit_id: id, _status: status, _reason: status === 'DITERIMA' ? '' : reason.trim(),
      });
      if (error) return { ok:false, error:error.message };
      setMessage(status === 'DITERIMA'
        ? 'Setoran telah diterima Owner dan dicatat dalam riwayat.'
        : status === 'DITOLAK'
          ? 'Pengajuan Setoran ditolak. Alasan disimpan dalam riwayat.'
          : 'Setoran ditandai belum diterima. Alasan disimpan dalam riwayat.');
      setOwnerDepositReviewId(null);
      try { await refreshFinance(); }
      catch { setMessage('Keputusan Owner sudah dicatat, tetapi daftar belum terbarui. Muat ulang sebelum memeriksa kembali; jangan ulangi keputusan.'); }
      return { ok:true };
    } catch (e) {
      return { ok:false, error:e instanceof Error ? e.message : 'Status keputusan belum dapat dikonfirmasi. Muat ulang dan periksa riwayat.' };
    } finally {
      ownerDecisionInFlight.current = false;
      setBusy(false);
    }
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
  const commissionHistory = useFinalClosingCommission(sessions.rows, !isTraining && (tab === 'Sesi Kas' || tab === 'Riwayat'));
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
  const autoClosing = useQuery({
    queryKey: ['finance-auto-closing-official', selectedSession?.id],
    enabled: tab === 'Closing' && Boolean(selectedSession?.id) && !isTraining,
    queryFn: async () => {
      if (!selectedSession) throw Error('Sesi kas belum dipilih');
      const { data, error } = await rpc('finance_auto_closing_preview', { _session_id: selectedSession.id });
      if (error) throw Error(error.message);
      return parseClosingAutoPreview(data);
    },
    refetchInterval: 15_000,
    staleTime: 0,
    retry: 1,
  });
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
  const finalClosings = sessions.rows.filter(row => row.status === 'FINAL').sort((a,b) => b.operational_date.localeCompare(a.operational_date) || (b.closed_at ?? '').localeCompare(a.closed_at ?? '') || b.id.localeCompare(a.id));
  const lastClosingPage = Math.max(0, Math.ceil(finalClosings.length / 15) - 1);
  const currentClosingPage = Math.min(closingPage, lastClosingPage);
  const closingNumber = (id: string) => closingNumbers.rows.find(row => row.session_id === id)?.closing_number as string | undefined;
  const closingDate = (day: string) => new Date(day+'T00:00:00+07:00').toLocaleDateString('id-ID',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Jakarta'});
  const closingAllocation = (snapshot: Record<string,unknown> | null) => snapshot?.['allocation_mode'] === 'SETOR_DIBAWA' ? snapshot['setoran_terencana'] : snapshot?.['setor_cash'];
  const closingReceived = (id: string) => deposits.loading || deposits.error ? null : deposits.rows.filter(d=>d.session_id===id && d.status==='DITERIMA' && (d.method==='CASH'||d.method==='Transfer')).reduce((sum,d)=>sum+Number(d.amount),0);
  const closingApproval = (id: string, planned: unknown) => {
    if (deposits.loading || deposits.error) return 'BELUM TERVERIFIKASI';
    const rows = deposits.rows.filter(d=>d.session_id===id);
    if (rows.some(d=>d.status==='MENUNGGU_KONFIRMASI_OWNER')) return 'MENUNGGU';
    const received = closingReceived(id);
    if (planned != null && Number(planned)>0 && received != null && received>=Number(planned)) return 'DISETUJUI';
    if (rows.some(d=>d.status==='DITOLAK')) return 'DITOLAK';
    return 'MENUNGGU';
  };
  // Read-only detail for a historical FINAL session. No Closing mutation.
  const closingDetailSession = sessions.rows.find(row => row.id === closingDetailSessionId && row.status === 'FINAL');
  const closingDetailSnapshot = closingDetailSession?.closing_snapshot
    && typeof closingDetailSession.closing_snapshot === 'object'
    && !Array.isArray(closingDetailSession.closing_snapshot)
    ? closingDetailSession.closing_snapshot as Record<string, unknown> : null;
  const closingDetailAutomatic = closingDetailSnapshot?.['settlement_mode'] === 'SYSTEM_CALCULATED';
  const closingDetailCommission = closingDetailSession
    ? closingCommissionFigures(
        closingDetailSnapshot, commissionHistory.data?.[closingDetailSession.id]?.amount ?? null,
        expenses.rows.filter(row => row.session_id === closingDetailSession.id),
        !expenses.loading && !expenses.error,
      )
    : null;
  const closingDetailAmount = (key: string) => {
    const value = closingDetailSnapshot?.[key];
    return value === null || value === undefined || !Number.isFinite(Number(value))
      ? 'Belum terverifikasi' : rupiah(Number(value));
  };
  const closingDetailAccepted = closingDetailSession && !deposits.loading && !deposits.error
    ? deposits.rows.filter(row => row.session_id === closingDetailSession.id
      && row.status === 'DITERIMA' && (row.method === 'CASH' || row.method === 'Transfer'))
      .reduce((sum,row)=>sum + Number(row.amount),0)
    : null;
  // Verified through immutable FINAL snapshots and the linked session ID.
  // The incoming amount is part of required Cash, never a new receipt.
  const closingDetailCarry = closingCarryLineage(closingDetailSession, sessions.rows,
    deposits.rows, !deposits.loading && !deposits.error);
  const tanggalPanjang = selectedSession
    ? new Date(`${selectedSession.operational_date}T00:00:00+07:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
    : '';
  const systemFinalDepositSessions = sessions.rows.filter(session => {
    const snapshot = session.closing_snapshot;
    return session.status === 'FINAL' && snapshot && typeof snapshot === 'object' &&
      !Array.isArray(snapshot) && (snapshot as Record<string, unknown>)['settlement_mode'] === 'SYSTEM_CALCULATED';
  }).sort((a,b)=>new Date(b.closed_at ?? 0).getTime()-new Date(a.closed_at ?? 0).getTime());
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
    const requiredCash = Number(snapshot['wajib_setor_cash']);
    const legacyAllCarried = snapshot['settlement_mode'] === 'SYSTEM_CALCULATED' &&
      snapshot['allocation_mode'] === 'SETOR_DIBAWA' &&
      Number.isSafeInteger(requiredCash) && requiredCash > 0 &&
      Number(snapshot['setoran_terencana']) === 0 && Number(snapshot['dibawa']) === requiredCash;
    const plannedCash = legacyAllCarried ? requiredCash : Number(snapshot['allocation_mode'] === 'SETOR_DIBAWA'
      ? snapshot['setoran_terencana'] : snapshot['setor_cash']);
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
        ] as const).filter(([label]) => label !== 'Refund' || isOwner).filter(([label]) => label !== 'Setoran' && label !== 'Arus Kas').map(([label, Icon]) =>
          <Button key={label} type="button" variant="outline" aria-pressed={tabUtama === label}
            onClick={() => pilihTab(label)}><Icon size={17} aria-hidden="true" />{label}</Button>)}
      </nav>
      {tab === 'Sesi Kas' && !selectedSession && <div className="mb-3 flex justify-end"><Button type="button" variant="outline" onClick={()=>pilihTab('Setoran')}>Riwayat Setoran</Button></div>}
      {tab === 'Arus Kas' && !selectedSession && <p role="status" className="mb-3 text-sm text-muted-foreground">Tidak ada sesi kas terpilih untuk menampilkan arus kas.</p>}
      {tab === 'Setoran' && <div className="mb-3 flex items-center gap-3"><Button type="button" variant="outline" onClick={()=>pilihTab('Sesi Kas')}>Kembali ke Sesi Kas</Button><span className="text-sm text-muted-foreground">Sesi Kas / Setoran</span></div>}
      {tab === 'Arus Kas' && <div className="mb-3 flex items-center gap-3"><Button type="button" variant="outline" onClick={()=>pilihTab('Riwayat')}>Kembali ke Riwayat</Button><span className="text-sm text-muted-foreground">Riwayat / Arus Kas</span></div>}
      {tab === 'Riwayat' && <div className="mb-3 flex justify-end"><Button type="button" variant="outline" onClick={()=>pilihTab('Arus Kas')}><ChartNoAxesCombined size={16}/> Lihat Arus Kas</Button></div>}
      {needsAssistedContext && <p role="alert" className="mb-4 rounded-md bg-secondary px-3 py-2 text-sm">Pilih sesi kas OPEN melalui Bantu Sesi Aktif. Sesi tidak dialihkan otomatis.</p>}
      {isOwner && (tab === 'Sesi Kas' || tab === 'Closing') && !deposits.loading && !deposits.error &&
        deposits.rows.some(row => row.status === 'MENUNGGU_KONFIRMASI_OWNER') && (
        <section className="kf-owner-pending-banner" aria-labelledby="kf-owner-pending-banner-title" data-owner-pending-deposit-shortcut>
          <div className="kf-owner-pending-banner-header">
            <ClipboardCheck size={22} aria-hidden="true"/>
            <div>
              <h3 id="kf-owner-pending-banner-title">Setoran Menunggu Persetujuan Owner</h3>
              <p>Closing sudah FINAL. Persetujuan dilakukan pada <strong>Sesi Kas → Setoran</strong>, setelah uang atau bukti Transfer benar-benar diterima.</p>
            </div>
          </div>
          <div className="kf-owner-pending-banner-list">
            {deposits.rows.filter(row => row.status === 'MENUNGGU_KONFIRMASI_OWNER')
              .sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime())
              .map(deposit => {
                const session = sessions.rows.find(row => row.id === deposit.session_id);
                return <div key={deposit.id} className="kf-owner-pending-banner-row">
                  <div className="kf-owner-pending-banner-session">
                    <strong>Sesi {session?.operational_date ?? 'Belum terverifikasi'}</strong>
                    <span>Setoran {deposit.method.toUpperCase()} · Menunggu keputusan</span>
                  </div>
                  <strong className="kf-owner-pending-banner-amount tabular-nums">{rupiah(Number(deposit.amount))}</strong>
                  <Button type="button" className="kf-owner-pending-banner-action" disabled={busy || ownerDecisionInFlight.current}
                    aria-label={'Periksa Setoran sesi ' + (session?.operational_date ?? 'tidak diketahui')}
                    onClick={() => setOwnerDepositReviewId(deposit.id)}>
                    <ClipboardCheck size={16} aria-hidden="true"/> Periksa Setoran
                  </Button>
                </div>;
              })}
          </div>
        </section>
      )}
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
      {tab === 'Ringkasan' && (
        <div className="kf-ringkasan-lima-panel">
          <Panel judul="Sesi Kas" sub="Status dan posisi kas sesi operasional yang dipilih."
            kanan={<Button type="button" variant="outline" onClick={() => pilihTab('Sesi Kas')}>Buka Detail Sesi Kas <ChevronRight size={15} aria-hidden="true"/></Button>}>
            {sessions.loading ? <p role="status" className="py-4 text-sm text-muted-foreground">Memuat status sesi kas…</p>
              : sessions.error ? <p role="alert" className="py-4 text-sm text-bahaya-foreground">Sesi kas belum dapat diverifikasi. Periksa koneksi atau hak akses.</p>
              : selectedSession ? <>
                <p className="mb-3 text-sm font-semibold">Status: <span className={selectedSession.status === 'OPEN' ? 'text-siap-foreground' : 'text-muted-foreground'}>{selectedSession.status}</span> · Operator: {nama(selectedSession.opened_by)}</p>
                <div className="kf-session-strip grid sm:grid-cols-2 lg:grid-cols-4">
                  {([
                    ['Tanggal Operasional', tanggalPanjang || selectedSession.operational_date, CalendarDays],
                    ['Saldo Awal', rupiah(Number(selectedSession.opening_cash)), Wallet],
                    ['Penerimaan Sesi', summarySessionId === selectedSession.id && angkaRingkasan(summary['payments_total'] as NumericSummaryValue) !== null ? rupiah(Number(summary['payments_total'])) : 'Belum terverifikasi', ArrowDownLeft],
                    ['Saldo Cash Sesi', hasExpectedCash ? rupiah(expectedCash) : 'Belum terverifikasi', Coins],
                  ] as const).map(([judul,nilai,Icon])=><div key={judul} className="flex min-w-0 items-center gap-3 lg:px-4 lg:first:pl-0">
                    <span className="ikon-bulat h-10 w-10 shrink-0 text-gold"><Icon size={19} aria-hidden="true"/></span>
                    <div className="min-w-0"><p className="text-xs text-muted-foreground">{judul}</p><p className="mt-1 break-words text-sm font-bold tabular-nums">{nilai}</p></div>
                  </div>)}
                </div>
                {!isTraining && !activeSession && selectedSession.status !== 'OPEN'
                  && !sessions.rows.some(session => session.status === 'OPEN') && (
                  <div data-panel="buka-sesi-ringkasan" className="mt-4 flex flex-wrap items-end gap-2">
                    <label className={label}><span className="mb-1.5 block">Saldo Awal</span><RpInput value={openingCash} onChange={setOpeningCash}/></label>
                    <Button type="button" disabled={busy} onClick={() => void openSession()}>Buka Sesi</Button>
                  </div>
                )}
              </> : <>
                <p className="mb-3 text-sm text-muted-foreground">Belum ada sesi kas yang dipilih atau aktif.</p>
                {!isTraining && !activeSession && !sessions.rows.some(session => session.status === 'OPEN') && (
                  <div data-panel="buka-sesi-ringkasan" className="flex flex-wrap items-end gap-2">
                    <label className={label}><span className="mb-1.5 block">Saldo Awal</span><RpInput value={openingCash} onChange={setOpeningCash}/></label>
                    <Button type="button" disabled={busy} onClick={() => void openSession()}>Buka Sesi</Button>
                  </div>
                )}
              </>}
          </Panel>
          <KeuanganRingkasanGrafik isTraining={isTraining}/>
          {isOwner&&<Panel judul="F&B" sub="Laporan harian Dapur Baturaden"><FnbFinance owner summary/></Panel>}
        </div>
      )}
      {tab === 'Kinerja Karyawan' && <p role="status">Membuka Kinerja Karyawan…</p>}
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
      {tab === 'Pengeluaran' && <RiwayatPengeluaranKeuangan isTraining={isTraining} position={posisiKode} />}
      {tab !== 'Ringkasan' && tab !== 'Komisi' && tab !== 'Pengeluaran' && tab !== 'Kinerja Karyawan' && (
      <div className="kf-grille kf-focus">
        {(tab === 'Sesi Kas' || tab === 'Arus Kas') && <div className="kf-colonne">
          {selectedSession && tab === 'Sesi Kas' && (
            <Panel judul="Sesi Kas Operasional" sub="Informasi kas dan transaksi pada sesi operasional yang dipilih." kanan={<span className="flex items-center gap-2 rounded-full border border-siap-foreground/30 bg-siap/40 px-4 py-1.5 text-sm font-semibold text-siap-foreground"><span className="h-2 w-2 rounded-full bg-siap-foreground" />{selectedSession.status}</span>}>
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
              <div className="kf-session-kpi-section">
                <div className="kf-session-section-heading">
                  <h3>Rincian Penerimaan dan Pengeluaran</h3>
                  <p>Ketuk nilai untuk membuka rincian pada menu terkait.</p>
                </div>
              <div className="kf-kpis kf-session-kpis grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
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
              </div>
            </Panel>
          )}
          {selectedSession && tab === 'Arus Kas' && <Panel judul="Arus Kas Operasional" sub="Pergerakan penerimaan dan pengeluaran sesi kas.">
            <KeuanganArus penerimaan={sessionPayments} pengeluaran={sessionExpenses} />
          </Panel>}
        </div>}
        {(tab === 'Setoran' || tab === 'Refund' || tab === 'Closing' || tab === 'Riwayat' || tab === 'Sesi Kas') && <div className="kf-colonne">
          {tab === 'Setoran' && (selectedSession || isOwner || systemFinalDepositSessions.length > 0) && (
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
              <div className="kf-setoran-allocations" data-system-auto-deposit-list>
                <div className="kf-setoran-allocations-heading">
                  <div>
                    <h3>Alokasi Setoran Closing</h3>
                    <p>Alokasi dari Closing FINAL. Penerimaan uang dipastikan melalui keputusan Owner.</p>
                  </div>
                </div>
                {!isTraining && systemFinalDepositSessions.map(session => {
                  const snapshot = session.closing_snapshot as Record<string, unknown>;
                  const split = snapshot['allocation_mode'] === 'SETOR_DIBAWA';
                  const amount = Number(split ? snapshot['setoran_terencana'] : snapshot['wajib_setor_cash']);
                  const carryAmount = Number(split ? snapshot['dibawa'] : 0);
                  const accepted = deposits.rows.find(d => d.session_id === session.id && d.status === 'DITERIMA');
                  const pending = deposits.rows.find(d => d.session_id === session.id && d.status === 'MENUNGGU_KONFIRMASI_OWNER');
                  const validAmount = Number.isSafeInteger(amount) && amount >= 0;
                  const allCarried = split && validAmount && amount === 0 &&
                    Number.isSafeInteger(carryAmount) && carryAmount > 0 &&
                    Number(snapshot['wajib_setor_cash']) === carryAmount;
                  const successor = allCarried ? sessions.rows.find(row =>
                    row.opening_source_session_id === session.id && row.status === 'OPEN' &&
                    Number(row.opening_cash) >= carryAmount) : undefined;
                  const due = allCarried ? carryAmount : amount;
                  const carryChain = allCarried ? closingCarryLineage(
                    session, sessions.rows, deposits.rows, !deposits.loading && !deposits.error) : null;
                  const linkedSetoran = carryChain?.outgoing?.includedInNextSetoran &&
                    carryChain.outgoing.toDate && carryChain.outgoing.successorSetoran !== null
                    ? carryChain.outgoing : null;
                  const includedInSuccessorSetoran = linkedSetoran !== null;
                  const status = accepted ? 'DITERIMA' : pending ? 'MENUNGGU' :
                    includedInSuccessorSetoran ? 'TERCAKUP_DI_PENERUS' :
                    allCarried && !successor ? 'PERLU_REKONSILIASI' : 'BELUM_DIAJUKAN';
                  return <div key={session.id} className="kf-setoran-allocation" data-status={status}>
                    <div className="kf-setoran-allocation-session">
                      <strong>Sesi {session.operational_date}</strong>
                      <span>FINAL · {split ? 'Alokasi Setor dan Dibawa' : 'Wajib Setor Cash'}</span>
                      {split && Number.isSafeInteger(carryAmount) && carryAmount > 0 && <small>Dibawa saat Closing: {rupiah(carryAmount)}</small>}
                    </div>
                    <div className="kf-setoran-allocation-money">
                      <span>{includedInSuccessorSetoran ? 'Saldo Dibawa ke Sesi Penerus' : allCarried ? 'Wajib Setor Cash' : split ? 'Alokasi Setoran' : 'Wajib Setor Cash'}</span>
                      <strong className="tabular-nums">{validAmount ? rupiah(due) : 'Belum terverifikasi'}</strong>
                    </div>
                    <div className="kf-setoran-allocation-decision">
                      <span className="kf-setoran-allocation-badge" data-status={status}>
                        {accepted ? 'Diterima Owner' : pending ? 'Menunggu keputusan' :
                          includedInSuccessorSetoran ? 'Termasuk Setoran Penerus' :
                          allCarried && !successor ? 'Perlu rekonsiliasi' : 'Wajib setor · Belum diajukan'}
                      </span>
                      {allCarried && !accepted && !pending && successor && canRequestClosingDeposit && !sessions.loading && !sessions.error && !deposits.loading && !deposits.error && (
                        <div className="mt-2 flex flex-wrap gap-2" aria-label="Ajukan Wajib Setor Closing lama">
                          <Button type="button" disabled={busy || deposits.loading || Boolean(deposits.error)}
                            onClick={() => void submitLegacyCarriedDeposit(session.id, 'CASH')}>Setor Cash</Button>
                          <Button type="button" disabled={busy || deposits.loading || Boolean(deposits.error)}
                            onClick={() => void submitLegacyCarriedDeposit(session.id, 'TRANSFER')}>Setor Transfer</Button>
                        </div>
                      )}
                      {linkedSetoran && <small className="block max-w-[290px] text-xs leading-relaxed">
                        Sudah termasuk alokasi Setoran {rupiah(linkedSetoran.successorSetoran!)}
                        {' '}sesi {linkedSetoran.toDate}. {ownerDepositStatusText(linkedSetoran.depositStatus)}.
                        Bukan kewajiban setor kedua.
                      </small>}
                      {allCarried && !accepted && !pending && !successor && !includedInSuccessorSetoran && <small className="block text-xs">Saldo sudah diteruskan ke sesi lain. Belum dapat dibuktikan termasuk dalam alokasi setoran penerus; perlu rekonsiliasi.</small>}
                      {!split && canRequestClosingDeposit && !accepted && !pending && validAmount && amount > 0 && <Button type="button"
                        disabled={busy || autoDepositInFlight.current || deposits.loading || Boolean(deposits.error)}
                        onClick={() => void submitAutoDeposit(session.id)}>Ajukan Setoran Wajib</Button>}
                    </div>
                  </div>;
                })}
                {!isTraining && systemFinalDepositSessions.length === 0 &&
                  <p className="kf-setoran-empty" role="status">Belum ada alokasi Setoran dari Closing otomatis FINAL.</p>}
              </div>
              {isTraining && selectedSession && <>{pendingDepositForSession && <p role="status" className="mb-3 rounded-md border border-gold/30 bg-gold/10 p-3 text-sm">Pengajuan Setoran {rupiah(Number(pendingDepositForSession.amount))} masih MENUNGGU PERSETUJUAN Owner. Tidak dapat mengajukan setoran lain pada sesi ini.</p>}{deposits.error && <p role="alert">Status Setoran gagal dimuat. Pengajuan dinonaktifkan demi keamanan.</p>}<div className="grid gap-3 sm:grid-cols-2">
                <label className={label}><span className="mb-1.5 block">Nominal Setoran</span><RpInput value={depositAmount} onChange={setDepositAmount} /></label>
                <label className={label}><span className="mb-1.5 block">Metode Setoran</span><PremiumSelect aria-label="Metode Setoran" value={depositMethod} onChange={(e) => setDepositMethod(e.target.value)} className={input}><option value="Transfer">Transfer Bank</option><option value="CASH">Cash</option></PremiumSelect></label>
                {depositMethod === 'Transfer' && !banks.rows.some((bank) => bank.active) && <p role="alert" className="sm:col-span-2 text-xs text-bahaya-foreground">Belum ada rekening Owner aktif. Setoran Transfer belum dapat diajukan; aktifkan rekening melalui Pengaturan Keuangan terlebih dahulu.</p>}
                 {depositMethod === 'Transfer' && banks.rows.some((bank) => bank.active) && <label className={`${label} sm:col-span-2`}><span className="mb-1.5 block">Rekening Tujuan</span><PremiumSelect aria-label="Rekening Tujuan" value={depositBankId} onChange={(e) => setDepositBankId(e.target.value)} className={input}><option value="">Rekening Owner</option>{banks.rows.filter((bank) => bank.active).map((bank) => <option key={bank.id} value={bank.id}>{bank.bank_name} · {bank.account_number}</option>)}</PremiumSelect></label>}
                <label className={`${label} sm:col-span-2`}><span className="mb-1.5 block">Referensi Transfer (Opsional)</span><input value={depositProof} onChange={(e) => setDepositProof(e.target.value)} className={input} placeholder="Contoh: TRF123456789" /></label>
              </div>
              <Button className="mt-4 w-full gap-2" disabled={busy || depositInFlight.current || deposits.loading || Boolean(deposits.error) || Boolean(pendingDepositForSession) || (depositMethod === 'Transfer' && !banks.rows.some((bank) => bank.active))} onClick={() => void submitDeposit()}><Send size={16} aria-hidden="true" />Ajukan Setoran</Button></>}
              {isOwner && deposits.rows.some(deposit => deposit.status === 'MENUNGGU_KONFIRMASI_OWNER') && (
                <div data-owner-pending-setoran-list className="mt-5 border-t border-gold/15 pt-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div><h3 className="font-semibold text-[#211c15]">Menunggu Keputusan Owner</h3>
                      <p className="mt-1 text-xs text-[#686050]">Pilih pengajuan untuk memeriksa rincian sebelum menyetujui.</p>
                    </div>
                    <span className="rounded-full border border-[#c8a367]/50 bg-[#f6e7c7] px-3 py-1 text-xs font-bold text-[#79521b]">
                      {deposits.rows.filter(d=>d.status==='MENUNGGU_KONFIRMASI_OWNER').length} pengajuan
                    </span>
                  </div>
                  <ul className="space-y-2">
                    {deposits.rows.filter(d => d.status === 'MENUNGGU_KONFIRMASI_OWNER')
                      .sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime()).map(deposit => {
                        const session = sessions.rows.find(row=>row.id===deposit.session_id);
                        return <li key={deposit.id} className="kf-owner-pending-item flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3 sm:p-4">
                          <div className="min-w-0">
                            <p className="text-[11px] text-[#d5c2a0]">Sesi {session?.operational_date ?? 'Tidak ditemukan'} · {deposit.method.toUpperCase()==='CASH'?'Setor Cash':'Setor Transfer'}</p>
                            <strong className="mt-1 block text-xl font-bold tabular-nums text-[#ffe5ac]">{rupiah(Number(deposit.amount))}</strong>
                            <p className="mt-1 text-xs text-[#e8c77e]">Menunggu konfirmasi Owner</p>
                          </div>
                          <Button type="button" className="kf-owner-review-open min-h-10 shrink-0 gap-2" disabled={busy || deposits.loading || Boolean(deposits.error)}
                            onClick={() => setOwnerDepositReviewId(deposit.id)}>
                            <ClipboardCheck size={16} aria-hidden="true"/> Periksa Setoran
                          </Button>
                        </li>;
                      })}
                  </ul>
                </div>
              )}
            </Panel>
          )}
          {tab === 'Setoran' && <RiwayatSetoranKeuangan
            deposits={deposits.rows} sessions={sessions.rows} employees={employees.rows} banks={banks.rows}
            loading={deposits.loading} error={deposits.error}
            isOwner={isOwner}
          />}
          {tab === 'Setoran' && handoffs.rows.filter((handoff) => handoff.status === 'MENUNGGU_HITUNG').length > 0 && <Panel judul="Serah terima DI LACI"><ul className="space-y-3">{handoffs.rows.filter((handoff) => handoff.status === 'MENUNGGU_HITUNG').map((handoff) => <li key={handoff.id} className="rounded-md bg-secondary p-3 text-sm"><p>Ekspektasi: {rupiah(Number(handoff.expected_amount))}</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><RupiahInput value={handoffActual} onChange={setHandoffActual} min="0" className={input} placeholder="Hitungan aktual" /><input value={handoffReason} onChange={(e) => setHandoffReason(e.target.value)} className={input} placeholder="Alasan selisih bila ada" /><Button disabled={busy} onClick={() => void confirmHandoff(handoff.id)}>Konfirmasi</Button></div></li>)}</ul></Panel>}
          {tab === 'Refund' && isOwner && (
            <Panel judul="Refund Tamu" sub="Catat pengembalian dana kepada tamu (atas persetujuan owner).">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={label}><span className="mb-1.5 block">Pilih Transaksi Check-in / Selesai</span><PremiumSelect aria-label="Transaksi refund" value={refundTransactionId} onChange={(e) => setRefundTransactionId(e.target.value)} className={input}><option value="">Pilih transaksi</option>{transactions.rows.filter((transaction) => canRefundTransactionStatus(transaction.status)).map((transaction) => <option key={transaction.id} value={transaction.id}>{nomorDenganArsip(transaction)}</option>)}</PremiumSelect></label>
                <label className={label}><span className="mb-1.5 block">Nominal Refund</span><RpInput value={refundAmount} onChange={setRefundAmount} /></label>
                <label className={label}><span className="mb-1.5 block">Sumber Dana</span><PremiumSelect aria-label="Sumber Dana" value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)} className={input}><option value="CASH">Cash</option><option value="QRIS">QRIS</option><option value="Transfer">Transfer</option></PremiumSelect></label>
                <label className={label}><span className="mb-1.5 block">Alasan Refund</span><input value={refundReason} onChange={(e) => setRefundReason(e.target.value)} className={input} placeholder="Contoh: Koreksi transaksi setelah Check-in" /></label>
                <details className="sm:col-span-2"><summary>Asal Dana &amp; Sesi Sumber</summary><div className="grid gap-3 sm:grid-cols-2"><label className={label}><span className="mb-1.5 block">Asal Dana</span><PremiumSelect aria-label="Asal Dana" value={refundSourceType} onChange={(e) => setRefundSourceType(e.target.value)} className={input}><option value="OWNER_FUNDS">Dana Owner</option><option value="SHIFT_CASH">Kas sesi</option><option value="DRAWER">Laci</option></PremiumSelect></label>
                {refundSourceType !== 'OWNER_FUNDS' && <label className={label}><span className="mb-1.5 block">Sesi Sumber</span><PremiumSelect aria-label="Sesi Sumber" value={refundSourceSessionId} onChange={(e) => setRefundSourceSessionId(e.target.value)} className={input}><option value="">Pilih sesi sumber</option>{sessions.rows.filter((session) => canSourceRefundFromSession(session.status)).map((session) => <option key={session.id} value={session.id}>{session.operational_date} · {nama(session.opened_by)}</option>)}</PremiumSelect></label>}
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
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gold/20 pb-4">
                <div className="kf-panel-heading">
                  <span className="ikon-bulat shrink-0 text-gold"><Layers size={23}/></span>
                  <div>
                    <h2 className="font-serif">Closing Sesi Kas Otomatis</h2>
                    <p className="mt-1 text-xs text-muted-foreground">Perhitungan terkunci berdasarkan pembayaran dan pengeluaran yang sudah tercatat.</p>
                  </div>
                </div>
              </div>
              {canCloseOthers && <PremiumSelect aria-label="Sesi kas yang ditangani" value={selectedSession.id} onChange={(e) => selectAssistedSession(e.target.value)} className={`${input} mt-4`}>
                {sessions.rows.filter(session => session.status === 'OPEN').map(session => <option key={session.id} value={session.id}>{session.operational_date} · {nama(session.opened_by)}</option>)}
              </PremiumSelect>}
              {isTraining && <p role="alert" className="mt-4 text-sm text-red-300">Closing tidak tersedia bagi akun Training.</p>}
              {!isTraining && autoClosing.isPending && <p role="status" className="mt-4 text-sm text-muted-foreground">Menghitung kewajiban setor dari database…</p>}
              {!isTraining && autoClosing.isError && <p role="alert" className="mt-4 rounded-lg border border-red-500/40 bg-red-950/25 p-3 text-sm text-red-200">
                Perhitungan Closing otomatis belum dapat diverifikasi. Tidak ada jumlah setor yang boleh diisi secara manual. {autoClosing.error?.message}
              </p>}
              {!isTraining && autoClosing.isSuccess && (
                <div className="kf-auto-closing mt-4" data-closing-auto-readonly>
                  <div className="kf-auto-closing-sheet">
                    <header className="kf-auto-closing-title">
                      <span className="kf-auto-closing-title-icon"><CalendarDays size={21} aria-hidden="true"/></span>
                      <h3>Rincian Closing · {tanggalPanjang}</h3>
                    </header>
                    <div className="kf-auto-closing-ledger">
                      <section className="kf-auto-closing-group" aria-labelledby="closing-group-summary">
                        <div className="kf-auto-closing-group-label">
                          <span className="kf-auto-closing-group-icon"><ChartNoAxesCombined size={22} aria-hidden="true"/></span>
                          <div><h4 id="closing-group-summary">Ringkasan</h4><p>Pendapatan, komisi, dan hasil bersih sesi.</p></div>
                        </div>
                        <dl className="kf-auto-closing-group-values">
                          <div className="kf-auto-closing-row"><dt>Total Pendapatan</dt><dd>{rupiah(autoClosing.data.total_gross)}<small>{autoClosing.data.payment_counts.total} pembayaran</small></dd></div>
                          <div className="kf-auto-closing-row kf-auto-closing-negative"><dt>Komisi 7% (sesuai aturan pembulatan sesi)</dt><dd>− {rupiah(autoClosing.data.commission_due)}</dd></div>
                          {autoClosing.data.refunds_total > 0 && <div className="kf-auto-closing-row kf-auto-closing-negative"><dt>Refund Tamu (semua metode)</dt><dd>− {rupiah(autoClosing.data.refunds_total)}</dd></div>}
                          <div className="kf-auto-closing-row kf-auto-closing-subtotal"><dt>Pendapatan Bersih Owner</dt><dd>{rupiah(autoClosing.data.owner_net)}</dd></div>
                        </dl>
                      </section>
                      <section className="kf-auto-closing-group" aria-labelledby="closing-group-methods">
                        <div className="kf-auto-closing-group-label">
                          <span className="kf-auto-closing-group-icon"><Wallet size={22} aria-hidden="true"/></span>
                          <div><h4 id="closing-group-methods">Metode Pembayaran</h4><p>Penerimaan yang tercatat menurut metode.</p></div>
                        </div>
                        <dl className="kf-auto-closing-group-values">
                          <div className="kf-auto-closing-row"><dt>Transfer</dt><dd>{rupiah(autoClosing.data.transfer)}<small>{autoClosing.data.payment_counts.transfer} pembayaran</small></dd></div>
                          <div className="kf-auto-closing-row"><dt>QRIS</dt><dd>{rupiah(autoClosing.data.qris)}<small>{autoClosing.data.payment_counts.qris} pembayaran</small></dd></div>
                          <div className="kf-auto-closing-row"><dt>Cash (penerimaan tunai)</dt><dd>{rupiah(autoClosing.data.cash)}<small>{autoClosing.data.payment_counts.cash} pembayaran</small></dd></div>
                          <div className="kf-auto-closing-row kf-auto-closing-subtotal"><dt>Cash setelah potongan komisi</dt><dd>{rupiah(autoClosing.data.cash - autoClosing.data.commission_due)}</dd></div>
                        </dl>
                      </section>
                      <section className="kf-auto-closing-group" aria-labelledby="closing-group-adjustments">
                        <div className="kf-auto-closing-group-label">
                          <span className="kf-auto-closing-group-icon"><ArrowUpRight size={22} aria-hidden="true"/></span>
                          <div><h4 id="closing-group-adjustments">Penyesuaian Cash</h4><p>Pengeluaran dan saldo awal yang dibawa.</p></div>
                        </div>
                        <dl className="kf-auto-closing-group-values">
                          <div className="kf-auto-closing-row kf-auto-closing-negative"><dt>Pengeluaran Cash (di luar komisi)<small>{autoClosing.data.expense_cash_count} catatan pengeluaran Cash (termasuk komisi bila sudah dibayar)</small></dt><dd>− {rupiah(autoClosing.data.expenses_cash_noncommission)}</dd></div>
                          {autoClosing.data.refunds_cash > 0 && <div className="kf-auto-closing-row kf-auto-closing-negative"><dt>Refund dari Kas Cash</dt><dd>− {rupiah(autoClosing.data.refunds_cash)}</dd></div>}
                          {autoClosing.data.opening_cash > 0 && <div className="kf-auto-closing-row kf-auto-closing-positive"><dt>Saldo Dibawa dari sesi sebelumnya {selectedSession.opening_source_session_id ? '(' + (sessions.rows.find(x=>x.id===selectedSession.opening_source_session_id)?.operational_date ?? 'sesi sebelumnya') + ')' : ''}<small>Saldo awal, bukan penerimaan atau omzet baru</small></dt><dd>+ {rupiah(autoClosing.data.opening_cash)}</dd></div>}
                        </dl>
                      </section>
                    </div>
                    <dl className="kf-auto-closing-row kf-auto-closing-total">
                      <span className="kf-auto-closing-total-icon"><Coins size={31} aria-hidden="true"/></span>
                      <dt>Wajib Setor Cash</dt>
                      <dd>{rupiah(autoClosing.data.wajib_setor_cash)}</dd>
                    </dl>
                    {autoClosing.data.deficit > 0 && <p role="alert" className="kf-auto-closing-deficit">Sesi mengalami defisit tercatat {rupiah(autoClosing.data.deficit)}. Wajib setor Cash Rp0; jangan gunakan talangan pribadi. Selisih harus ditindaklanjuti Owner.</p>}
                    <div className="kf-auto-closing-notes" aria-label="Penjelasan perhitungan Closing">
                      <div><Info size={19} aria-hidden="true"/><p>Total Pendapatan adalah jumlah uang yang benar-benar dicatat sebagai pembayaran, termasuk tambahan tamu, overtime, atau extend bila sudah dibayarkan; tidak dihitung dua kali. Pembayaran Transfer dan QRIS tidak termasuk Cash yang dibawa karyawan.</p></div>
                      {autoClosing.data.commission_reserved > 0 && <div><Coins size={19} aria-hidden="true"/><p><strong>Komisi yang disisihkan tetapi belum tercatat dibayarkan: {rupiah(autoClosing.data.commission_reserved)}.</strong> Angka tersebut bukan Setoran Owner dan bukan bukti pembayaran komisi.</p></div>}
                      {autoClosing.data.commission_paid_cash > 0 && <div><BadgeCheck size={19} aria-hidden="true"/><p>Komisi yang sudah tercatat dibayarkan tunai: {rupiah(autoClosing.data.commission_paid_cash)}. Sudah termasuk pemotongan komisi, tidak dikurangi dua kali.</p></div>}
                      <div><ShieldCheck size={19} aria-hidden="true"/><p>Nominal <strong>Wajib Setor Cash</strong> dihitung otomatis dan wajib diajukan seluruhnya. Pilih Setor Cash atau Setor Transfer. Setoran baru diterima setelah Owner memastikan uang atau bukti transfer benar-benar diterima.</p></div>
                    </div>
                  </div>
                </div>
              )}
              {closingInlineError && <p id="closing-inline-error" role="alert" aria-live="assertive" className="mt-3 rounded-lg border border-red-500/50 bg-red-950/60 px-3 py-2.5 text-sm font-semibold text-red-100">{closingInlineError}</p>}
              {!isTraining && <Button className="mt-4 w-full gap-2" disabled={busy || !autoClosing.isSuccess || selectedSession.status !== 'OPEN'} onClick={() => void closeSession()}>
                <Check size={16} aria-hidden="true"/>{busy ? 'Memproses…' : 'Finalkan Closing Otomatis'}
              </Button>}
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
          {selectedSession && tab === 'Sesi Kas' && (
            <Panel judul="Status Setoran Sesi" sub="Penerimaan Owner mengikuti keputusan Setoran, bukan nominal alokasi Closing."
              kanan={<Button type="button" variant="outline" onClick={()=>pilihTab('Setoran')}>
                Riwayat Setoran <ChevronRight size={15} aria-hidden="true"/>
              </Button>}>
              {deposits.loading ? <p role="status" className="py-3 text-sm">Memuat status Setoran…</p>
              : deposits.error ? <p role="alert" className="py-3 text-sm">Status Setoran belum dapat diverifikasi. Periksa koneksi sebelum mencocokkan nominal.</p>
              : <div className="kf-session-deposit-overview">
                <div data-status="DITERIMA">
                  <BadgeCheck size={21} aria-hidden="true"/>
                  <span>Diterima Owner</span>
                  <strong className="tabular-nums">{rupiah(total(confirmedDeposits))}</strong>
                  <small>{confirmedDeposits.length} setoran dikonfirmasi</small>
                </div>
                <div data-status="MENUNGGU">
                  <Clock size={21} aria-hidden="true"/>
                  <span>Menunggu Keputusan</span>
                  <strong className="tabular-nums">{rupiah(total(waitingDeposits))}</strong>
                  <small>{waitingDeposits.length} pengajuan menunggu Owner</small>
                </div>
              </div>}
            </Panel>
          )}
          {tab === 'Riwayat' && !isTraining && (
            <Panel judul="Riwayat Closing">
              <div className="kf-closing-history-table" role="region" aria-label="Riwayat Closing" tabIndex={0}>
                <table className="w-full min-w-[1150px] text-left text-sm">
                  <thead><tr>
                    <th>HARI/TANGGAL</th><th>ID CLOSING</th><th>ADMIN</th>
                    <th className="text-right">OMZET KOTOR</th><th className="text-right">UANG TUNAI</th>
                    <th className="text-right">KOMISI</th><th className="text-right">ALOKASI SETORAN</th>
                    <th className="text-center">STATUS</th><th className="text-right">DITERIMA OWNER</th>
                  </tr></thead>
                  <tbody>
                    {sessions.loading || sessions.error ? <tr><td colSpan={9} role="status" className="text-center">{sessions.error?'Riwayat Closing gagal dimuat.':'Memuat Riwayat Closing…'}</td></tr> :
                      finalClosings.length===0 ? <tr><td colSpan={9} className="text-center">Belum ada Closing.</td></tr> :
                      finalClosings.slice(currentClosingPage*15,currentClosingPage*15+15).map(session=>{
                        const snapshot = session.closing_snapshot && typeof session.closing_snapshot === 'object' && !Array.isArray(session.closing_snapshot) ? session.closing_snapshot as Record<string,unknown> : null;
                        const commission=closingCommissionFigures(snapshot,commissionHistory.data?.[session.id]?.amount ?? null,expenses.rows.filter(row=>row.session_id===session.id),!expenses.loading&&!expenses.error);
                        const money=(raw:unknown)=>raw==null||raw===''||!Number.isFinite(Number(raw))?'—':rupiah(Number(raw));
                        const allocated=closingAllocation(snapshot);
                        const received=closingReceived(session.id);
                        const status=closingApproval(session.id,allocated);
                        return <tr key={session.id}>
                          <td className="kf-closing-history-date"><strong>{closingDate(session.operational_date)}</strong></td>
                          <td><button type="button" className="kf-closing-id" onClick={()=>setClosingDetailSessionId(session.id)} aria-label={`Detail Closing ${closingNumber(session.id) ?? session.operational_date}`}>{closingNumber(session.id) ?? 'Lihat detail'}</button></td>
                          <td>{nama(session.opened_by)}</td>
                          <td className="text-right tabular-nums font-semibold whitespace-nowrap">{money(snapshot?.['total_gross'])}</td>
                          <td className="text-right tabular-nums whitespace-nowrap">{money(snapshot?.['cash'])}</td>
                          <td className="text-right tabular-nums font-semibold whitespace-nowrap">{money(commission.official)}</td>
                          <td className="text-right tabular-nums whitespace-nowrap">{money(allocated)}</td>
                          <td className="text-center"><span className="kf-closing-stamp" data-status={status}>{status}</span></td>
                          <td className="text-right tabular-nums whitespace-nowrap">{money(received)}</td>
                        </tr>;
                      })}
                  </tbody>
                </table>
              </div>
              {closingNumbers.error && <p role="status" className="mt-2 text-xs text-muted-foreground">ID Closing belum aktif; rincian tetap dapat dibuka.</p>}
              <div className="kf-setoran-history-pager">
                <span>{finalClosings.length ? currentClosingPage*15+1 : 0}–{Math.min((currentClosingPage+1)*15,finalClosings.length)} dari {finalClosings.length} Closing</span>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" aria-label="Halaman sebelumnya" disabled={currentClosingPage===0||sessions.loading} onClick={()=>setClosingPage(currentClosingPage-1)}><ChevronLeft size={16}/></Button>
                  <span>{currentClosingPage+1} / {lastClosingPage+1}</span>
                  <Button type="button" variant="outline" size="sm" aria-label="Halaman berikutnya" disabled={currentClosingPage>=lastClosingPage||sessions.loading} onClick={()=>setClosingPage(currentClosingPage+1)}><ChevronRight size={16}/></Button>
                </div>
              </div>
              <AlertDialog open={Boolean(closingDetailSession)} onOpenChange={open=>{if(!open)setClosingDetailSessionId(null);}}>
                <AlertDialogContent className="kf-closing-history-dialog w-[calc(100vw-2rem)] max-w-[790px] max-h-[90dvh] overflow-y-auto">
                  <AlertDialogTitle className="sr-only">Detail Closing</AlertDialogTitle>
                  <AlertDialogDescription className="sr-only">Rincian kas, komisi, alokasi dan penerimaan Owner.</AlertDialogDescription>
                  <HeaderDetail title="Detail Closing" nomor={closingDetailSession ? closingNumber(closingDetailSession.id) ?? 'Belum tersedia' : '—'} onClose={()=>setClosingDetailSessionId(null)} panorama/>
                  {closingDetailSession && <div className="kf-closing-history-detail">
                    <div className="kf-closing-history-detail-status">
                      <span className="kf-closing-stamp" data-status={closingApproval(closingDetailSession.id,closingAllocation(closingDetailSnapshot))}>{closingApproval(closingDetailSession.id,closingAllocation(closingDetailSnapshot))}</span>
                      <strong><CalendarDays size={17} aria-hidden="true"/>{closingDetailSession.closed_at
                        ? new Date(closingDetailSession.closed_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'})+' WIB'
                        : 'Waktu FINAL tidak tersedia'}</strong>
                    </div>
                    <BagianDetail title="Informasi Closing" icon={Layers}><div className="flex flex-wrap gap-x-6 gap-y-2 text-sm"><span>Hari/Tanggal: <strong>{closingDate(closingDetailSession.operational_date)}</strong></span><span>Admin: <strong>{nama(closingDetailSession.opened_by)}</strong></span></div></BagianDetail>
                    <BagianDetail title="Rincian Keuangan" icon={Wallet}><dl className="kf-closing-history-ledger">
                      {([
                        ['Omzet Kotor',closingDetailAmount('total_gross'),Coins],
                        ['Uang Tunai',closingDetailAmount('cash'),Banknote],
                        ['Pengeluaran Cash Nonkomisi',closingDetailAmount('cash_expenses_noncommission'),ArrowUpRight],
                        ['Cash Diharapkan',closingDetailAmount('expected_cash'),Coins],
                        ['Komisi Resmi',closingDetailCommission?.official===null||!closingDetailCommission?'Belum terverifikasi':rupiah(closingDetailCommission.official),Percent],
                        ['Komisi Dibayar Cash (Tercatat)',closingDetailCommission?.cashPaid===null||!closingDetailCommission?'Belum terverifikasi':rupiah(closingDetailCommission.cashPaid),Wallet],
                        ['Sisa Komisi',closingDetailCommission?.remaining===null||!closingDetailCommission?'Belum terverifikasi':rupiah(closingDetailCommission.remaining),Coins],
                        ...(closingDetailCarry.incoming ? [
                          [`Saldo Dibawa dari Sesi ${closingDetailCarry.incoming.fromDate}`, rupiah(closingDetailCarry.incoming.amount), Wallet] as const,
                          ['Hasil Kas Bersih Sesi Ini', rupiah(closingDetailCarry.incoming.currentSessionNetCash), Coins] as const,
                        ] : []),
                        ...(closingDetailCarry.outgoing ? [
                          [closingDetailCarry.outgoing.toDate
                            ? `Saldo Dibawa ke Sesi ${closingDetailCarry.outgoing.toDate}`
                            : 'Saldo Dibawa ke Sesi Berikutnya', rupiah(closingDetailCarry.outgoing.amount), ArrowUpRight] as const,
                        ] : []),
                        [closingDetailAutomatic?'Wajib Setor Cash Sistem':'Cash Fisik',closingDetailAmount(closingDetailAutomatic?'wajib_setor_cash':'physical_cash_count'),Upload],
                        ['Alokasi Setoran Cash/Transfer',closingDetailAmount(closingDetailAutomatic&&closingDetailSnapshot?.['allocation_mode']==='SETOR_DIBAWA'?'setoran_terencana':'setor_cash'),ArrowUpRight],
                        ['Setoran Diterima Owner',closingDetailAccepted===null?'Belum terverifikasi':rupiah(closingDetailAccepted),Landmark],
                        ['Selisih Cash',closingDetailAutomatic?'Tidak dihitung dalam Closing otomatis':closingDetailAmount('cash_difference'),ClipboardCheck],
                      ] as const).map(([label,value,RowIcon])=><div key={label} className={'kf-closing-history-ledger-row'+(label === (closingDetailAutomatic ? 'Wajib Setor Cash Sistem' : 'Cash Fisik') ? ' kf-closing-history-highlight' : '')}>
                        <span className="kf-closing-history-row-icon"><RowIcon size={19} aria-hidden="true"/></span>
                        <dt>{label}</dt><dd className="tabular-nums">{value}</dd>
                      </div>)}
                    </dl></BagianDetail>
                    {(closingDetailCarry.incoming || closingDetailCarry.outgoing) && (
                      <section className="kf-closing-carry-lineage" aria-label="Jejak saldo antar sesi">
                        <h3>Jejak Saldo Antar Sesi</h3>
                        {closingDetailCarry.incoming && <p>
                          <strong>Asal saldo:</strong> {rupiah(closingDetailCarry.incoming.amount)} dari sesi {closingDetailCarry.incoming.fromDate}
                          {' '}sudah masuk sebagai saldo awal sesi ini. Hasil kas bersih sesi ini {rupiah(closingDetailCarry.incoming.currentSessionNetCash)},
                          sehingga Wajib Setor Cash {rupiah(closingDetailCarry.incoming.totalRequired)}.
                          Saldo bawaan bukan pendapatan baru dan tidak dihitung ulang sebagai komisi.
                        </p>}
                        {closingDetailCarry.outgoing && <p>
                          <strong>Saldo diteruskan:</strong> {rupiah(closingDetailCarry.outgoing.amount)}
                          {closingDetailCarry.outgoing.toDate
                            ? ` ke sesi ${closingDetailCarry.outgoing.toDate}`
                            : ' ke sesi berikutnya (belum dapat diverifikasi)'}.
                          {closingDetailCarry.outgoing.includedInNextSetoran && closingDetailCarry.outgoing.successorSetoran !== null
                            ? <> Nilai ini <strong>sudah termasuk</strong> dalam alokasi Setoran {rupiah(closingDetailCarry.outgoing.successorSetoran)}
                                {' '}pada sesi penerus, bukan kewajiban setor kedua.
                                {' '}Status: {ownerDepositStatusText(closingDetailCarry.outgoing.depositStatus)}.</>
                            : <> Pengajuan setoran dari sesi penerus belum dapat dipastikan.
                                {' '}Jangan membuat setoran ganda sebelum rekonsiliasi.</>}
                        </p>}
                      </section>
                    )}
                    <div className="kf-closing-history-notes">
                      {closingDetailCommission && <p className="kf-closing-history-detail-note"><Info size={18} aria-hidden="true"/><span><strong>Status Komisi:</strong> {closingDetailCommission.status}. Sisa komisi bukan penerimaan atau pengeluaran baru.</span></p>}
                      {closingDetailAutomatic && <p className="kf-closing-history-detail-note"><Info size={18} aria-hidden="true"/><span><strong>Alokasi Closing</strong> adalah kewajiban setor; nominal diterima Owner berasal dari pengajuan Setoran berstatus DITERIMA.</span></p>}
                      {isOwner && !deposits.loading && !deposits.error &&
                        deposits.rows.some(row => row.session_id === closingDetailSession.id && row.status === 'MENUNGGU_KONFIRMASI_OWNER') && (
                        <div className="kf-closing-detail-pending">
                          <p>Setoran dari sesi ini masih menunggu keputusan Owner. Closing FINAL tidak memerlukan persetujuan ulang. Konfirmasi hanya dilakukan setelah setoran benar-benar diterima.</p>
                          <Button type="button" className="kf-closing-pending-review"
                            onClick={() => {
                              const pending = deposits.rows.find(row => row.session_id === closingDetailSession.id && row.status === 'MENUNGGU_KONFIRMASI_OWNER');
                              if (!pending) return;
                              setClosingDetailSessionId(null);
                              setOwnerDepositReviewId(pending.id);
                            }}><ClipboardCheck size={16} aria-hidden="true"/> Periksa Setoran</Button>
                        </div>
                      )}
                      {commissionHistory.data?.[closingDetailSession.id]?.error && <p role="alert" className="kf-closing-history-detail-note"><Info size={18} aria-hidden="true"/><span>Rekonsiliasi komisi belum dapat dibaca.</span></p>}
                    </div>
                  </div>}
                  <AlertDialogFooter className="kf-closing-history-footer">
                    <Button type="button" variant="outline" onClick={()=>setClosingDetailSessionId(null)}>Tutup</Button>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </Panel>
          )}
        </div>}
      </div>
      )}
      </div>
      <AlertDialog open={closingConfirm !== null} onOpenChange={(open) => {
        if (!open && !busy) { setClosingConfirm(null); setClosingConfirmError(''); }
      }}>
        <AlertDialogContent
          data-closing-confirm-dialog
          className="kf-closing-confirm-dialog max-h-[min(90dvh,760px)] w-[calc(100vw-2rem)] max-w-[580px] overflow-y-auto rounded-[22px] p-0"
          onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }}
        >
          <div className="kf-closing-confirm-head px-5 pb-5 pt-6 sm:px-7 sm:pt-7">
            <div className="mb-4 flex items-center gap-3">
              <span className="kf-closing-confirm-seal flex size-12 shrink-0 items-center justify-center rounded-2xl"><ShieldCheck size={24} aria-hidden="true" /></span>
              <div className="min-w-0">
                <span className="kf-closing-confirm-eyebrow block text-[10px] font-bold uppercase tracking-[.19em]">Baturaden 25 Homestay</span>
                <AlertDialogTitle className="mt-1 font-serif text-[25px] font-semibold leading-tight sm:text-[29px]">Konfirmasi Final Closing</AlertDialogTitle>
              </div>
            </div>
            <AlertDialogDescription className="text-[13px] leading-relaxed">
              Periksa nominal kewajiban setor sebelum mengakhiri sesi kas. Nominal dihitung sistem dan tidak bisa diubah.
            </AlertDialogDescription>
            <div className="kf-closing-confirm-session mt-4 flex items-center gap-2 text-xs">
              <CalendarDays size={14} aria-hidden="true" />
              <span>Sesi operasional: <strong>{closingConfirm?.operationalDate}</strong></span>
            </div>
          </div>
          {closingConfirm && (
            <div className="px-5 pb-5 sm:px-7 sm:pb-7">
              <div className="kf-closing-confirm-hero rounded-2xl px-5 py-5 text-center">
                <p className="text-xs font-semibold uppercase tracking-[.14em]">Wajib Setor Cash</p>
                <strong className="mt-2 block text-[clamp(26px,6vw,36px)] font-black tabular-nums leading-tight">{rupiah(closingConfirm.wajibSetorCash)}</strong>
                <span className="mt-2 block text-xs">Nominal resmi berdasarkan Closing otomatis</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="kf-closing-confirm-mini rounded-xl p-3 sm:p-4">
                  <span className="block text-xs">Komisi Sesi</span>
                  <strong className="mt-2 block text-base font-semibold tabular-nums sm:text-lg">{rupiah(closingConfirm.commissionDue)}</strong>
                </div>
                <div className="kf-closing-confirm-mini rounded-xl p-3 sm:p-4">
                  <span className="block text-xs">Transfer Tercatat</span>
                  <strong className="mt-2 block text-base font-semibold tabular-nums sm:text-lg">{rupiah(closingConfirm.transfer)}</strong>
                </div>
              </div>
              <div className="kf-closing-confirm-note mt-4 flex gap-3 rounded-xl p-4 text-xs leading-relaxed">
                <LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>Closing akan menjadi <strong>FINAL dan tidak dapat diubah</strong>. Angka Wajib Setor adalah kewajiban karyawan, <strong>bukan bukti uang fisik telah diterima Owner</strong>. Penerimaan tetap harus dikonfirmasi Owner melalui Setoran.</p>
              </div>
              {closingConfirmError && <p role="alert" aria-live="assertive" className="mt-3 rounded-lg border border-red-400/40 bg-red-950/45 p-3 text-xs text-red-100">{closingConfirmError}</p>}
              <AlertDialogFooter className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:space-x-0">
                <Button type="button" variant="outline" className="kf-closing-confirm-cancel min-h-11 sm:min-w-[130px]" disabled={busy} onClick={() => { setClosingConfirm(null); setClosingConfirmError(''); }}>Batal</Button>
                <Button type="button" className="kf-closing-confirm-action min-h-11 gap-2 sm:min-w-[240px]" disabled={busy} onClick={() => void confirmCloseSession()}>
                  <ShieldCheck size={17} aria-hidden="true" />{busy ? 'Memproses Closing…' : 'Ya, Finalkan Closing'}
                </Button>
              </AlertDialogFooter>
            </div>
          )}
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={allocationDialog !== null} onOpenChange={(open) => {
        if (!open && !busy) { setAllocationDialog(null); setAllocationError(''); }
      }}>
        <AlertDialogContent data-closing-allocation-dialog
          className="kf-closing-confirm-dialog max-h-[min(92dvh,790px)] w-[calc(100vw-2rem)] max-w-[600px] overflow-y-auto rounded-[22px] p-0"
          onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }}>
          <div className="kf-closing-confirm-head px-5 pb-4 pt-6 sm:px-7 sm:pt-7">
            <div className="flex items-center gap-3">
              <span className="kf-closing-confirm-seal flex size-12 shrink-0 items-center justify-center rounded-2xl"><Landmark size={24} aria-hidden="true" /></span>
              <div>
                <span className="kf-closing-confirm-eyebrow block text-[10px] font-bold uppercase tracking-[.19em]">Baturaden 25 Homestay · Langkah terakhir</span>
                <AlertDialogTitle className="mt-1 font-serif text-[25px] font-semibold leading-tight">Metode Setoran</AlertDialogTitle>
              </div>
            </div>
            <AlertDialogDescription className="mt-3 text-[13px] leading-relaxed">
              Pilih Setor Cash atau Setor Transfer. Nominal Wajib Setor ditentukan oleh sistem dan tidak dapat diubah.
            </AlertDialogDescription>
            <p className="kf-closing-confirm-session mt-3 text-xs">Sesi {allocationDialog?.operationalDate}</p>
          </div>
          {allocationDialog && (() => {
            let breakdown: ReturnType<typeof calculateClosingAllocation> | null = null;
            try { breakdown = calculateClosingAllocation(allocationDialog.requiredCash,allocationDialog.priority,
              allocationDialog.firstAmount,allocationDialog.method); } catch { /* Show validation on click. */ }
            return <div className="px-5 pb-6 sm:px-7 sm:pb-7">
              <div className="kf-closing-confirm-hero rounded-2xl px-5 py-4 text-center">
                <p className="text-xs font-semibold uppercase tracking-[.13em]">Total Cash yang harus dipertanggungjawabkan</p>
                <strong className="mt-1 block text-[clamp(25px,6vw,36px)] font-black tabular-nums">{rupiah(allocationDialog.requiredCash)}</strong>
              </div>
              <div className="mt-4 rounded-xl border border-[#b49053]/40 bg-black/30 px-4 py-3 text-sm">
                <span className="block font-semibold">Wajib Setor (ditentukan sistem)</span>
                <strong className="mt-2 block text-xl font-bold tabular-nums text-[#fff1ce]">{rupiah(allocationDialog.requiredCash)}</strong>
              </div>
              <fieldset className="mt-4">
                <legend className="mb-2 text-sm font-semibold">Pilih metode setoran</legend>
                <div className="grid grid-cols-2 gap-2">
                  {(['CASH','TRANSFER'] as const).map(method => (
                    <button type="button" key={method} disabled={busy}
                      aria-pressed={allocationDialog.method===method}
                      className={`kf-allocation-choice rounded-xl px-3 py-3 text-sm font-semibold ${allocationDialog.method===method ? 'kf-allocation-selected' : ''}`}
                      onClick={() => setAllocationDialog(prev => prev ? {...prev,method}:null)}>
                      {method==='CASH'?'Setor Cash':'Setor Transfer'}
                    </button>
                  ))}
                </div>
                {allocationDialog.method==='TRANSFER' && <p className="mt-2 text-xs text-[#e4c99d]">Setor Transfer adalah penyetoran uang tunai karyawan melalui bank, bukan pembayaran Transfer dari tamu. Status menunggu verifikasi Owner.</p>}
              </fieldset>
              <div className="kf-allocation-breakdown mt-4 rounded-xl border border-[#bd985a]/30 p-4 text-sm">
                <div className="flex justify-between gap-3"><span>Setor ke Owner {breakdown?.setor ? '('+(allocationDialog.method==='CASH'?'Cash':'Transfer')+')':''}</span><strong className="tabular-nums">{breakdown ? rupiah(breakdown.setor) : 'Periksa nominal'}</strong></div>
                <div className="mt-3 flex justify-between gap-3"><span>Dibawa ke sesi berikutnya</span><strong className="tabular-nums">{breakdown ? rupiah(breakdown.dibawa) : '—'}</strong></div>
                <div className="mt-3 flex justify-between gap-3 border-t border-[#c7a365]/30 pt-3 font-bold text-[#ffe0a1]"><span>Total dialokasikan</span><strong className="tabular-nums">{breakdown ? rupiah(breakdown.setor+breakdown.dibawa):'—'}</strong></div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#d9c7a7]">Wajib Setor diajukan kepada Owner dan tetap <strong>menunggu persetujuan</strong> sampai uang tunai atau bukti transfer benar-benar diterima.</p>
              {allocationError && <p role="alert" aria-live="assertive" className="mt-3 rounded-lg border border-red-400/50 bg-red-950/50 p-3 text-xs text-red-100">{allocationError}</p>}
              <AlertDialogFooter className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:space-x-0">
                <Button type="button" variant="outline" className="kf-closing-confirm-cancel min-h-11 sm:min-w-[125px]" disabled={busy} onClick={() => {setAllocationDialog(null);setAllocationError('');}}>Batal</Button>
                <Button type="button" className="kf-closing-confirm-action min-h-11 gap-2 sm:min-w-[255px]" disabled={busy || !breakdown}
                  onClick={() => void finalizeAllocatedClosing()}>
                  <ShieldCheck size={17} aria-hidden="true" />{busy?'Menyimpan…':breakdown?.setor?'Finalkan & Kirim Permintaan Setor':'Finalkan & Simpan Saldo Dibawa'}
                </Button>
              </AlertDialogFooter>
            </div>;
          })()}
        </AlertDialogContent>
      </AlertDialog>
      <OwnerDepositApprovalDialog
        selected={isOwner ? deposits.rows.find(d=>d.id===ownerDepositReviewId && d.status==='MENUNGGU_KONFIRMASI_OWNER') ?? null : null}
        sessions={sessions.rows} deposits={deposits.rows} employees={employees.rows} banks={banks.rows}
        busy={busy} onClose={() => { if (!busy) setOwnerDepositReviewId(null); }}
        onDecision={decideDeposit}
      />
      {depositPopup && <div role="presentation" className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="deposit-popup-title" className="kf-deposit-feedback-dialog w-full max-w-md rounded-xl border border-gold/40 bg-background p-6 shadow-2xl">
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
