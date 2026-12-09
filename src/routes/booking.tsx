import { rpc } from "@/lib/data-live";
import { openWhatsApp } from '@/lib/whatsapp';
import { DetailTransaksi } from '@/components/detail-transaksi';
import { PindahKamarBerhasil, type RoomTransferSuccess } from '@/components/pindah-kamar-berhasil';
import '@/components/tambah-tamu-reference.css';
import '@/components/pindah-kamar-reference.css';
import '@/components/transaksi-warm.css';
import '@/components/booking-transaksi-table.css';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, X, Search, CalendarDays, ArrowUpDown, Phone, Circle, Settings2, ArrowLeftRight, Eye, History } from 'lucide-react';
import { Kerangka } from '@/components/kerangka';
import { RupiahInput } from '@/components/rupiah-input';
import { FormulirPemesanan } from '@/components/formulir-pemesanan';
import { Button } from '@/components/ui/button';
import { LencanaTeks } from '@/components/status-kamar';
import { useTable, useTransaksiOperasional } from '@/lib/data-live';
import { rupiah } from '@/lib/data-contoh';
import { supabase } from '@/integrations/supabase/client';
import { meta } from '@/lib/meta';
import { usePeran } from '@/lib/peran';
import { useSesiKasKonteks } from '@/lib/sesi-kas';
import {
  recordTransactionPaymentCombined,
  recordTrainingTransactionPaymentCombined,
  shouldUseCombinedPayment,
  type CombinedPaymentComponent,
} from '@/lib/combined-payments';
import { featureFlags } from '@/lib/feature-flags';
import { isBookingRescheduleWindowClosed, isNewBookingCheckInTooNear } from '@/lib/booking-reschedule-window';
import { eligibleTransferRooms, roomTransferQuote, type RoomPricingGroup } from '@/lib/room-transfer-pricing';
import { choosePaymentMethods, amountAfterPaymentSwitch } from '@/lib/payment-method-choice';
import { usePaymentConfirmation } from '@/lib/use-payment-confirmation';
import { DialogCheckInBerhasil } from '@/components/konfirmasi-pembayaran';
import { rincianPembayaranBooking } from '@/lib/booking-payment-breakdown';
import { summarizeTransactionPayments, totalVisibleTransactionPayments } from '@/lib/transaksi-payment-summary';
import { OwnerBookingHistoricalCorrection } from '@/components/owner-booking-historical-correction';
import { ManualWhatsAppReminders } from '@/components/pengingat-whatsapp-manual';

export const Route = createFileRoute('/booking')({
  head: () =>
    meta(
      'Pemesanan',
      'Kelola reservasi dan kedatangan tamu Baturaden 25 Homestay.',
    ),
  validateSearch: (s: Record<string, unknown>): { bagian?: 'semua' | 'hari-ini' | 'besok' | 'mendatang' | undefined; checkin?: string | undefined; pindah?: string | undefined } => ({
    bagian: ['semua', 'hari-ini', 'besok', 'mendatang'].includes(String(s['bagian'])) ? (s['bagian'] as 'semua') : undefined,
    checkin: typeof s['checkin'] === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s['checkin'])
      ? s['checkin'] : undefined,
    pindah: typeof s['pindah'] === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s['pindah'])
      ? s['pindah'] : undefined,
  }),
  component: Halaman,
});

function kunciWib(offsetHari: number) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(Date.now() + offsetHari * 86400000));
}

type MetodePembayaran = 'Cash' | 'QRIS' | 'Transfer';

function kodePaket(name: string | undefined) {
  const kode: Record<string, string> = {
    'Paket 2 Jam': 'P2',
    'Paket 4 Jam': 'P4',
    'Paket 6 Jam': 'P6',
    'Paket 12 Jam': 'P12',
    'Paket 24 Jam': 'P24',
    'Paket Pagi': 'PP',
    'Paket Malam': 'PM',
    'Paket Harian': 'PH',
    'Paket Mingguan': 'PW',
  };

  return name ? (kode[name] ?? name) : '—';
}

type BookingArrival = 'upcoming' | 'waiting' | 'late' | 'action' | 'verify';

function bookingArrival(
  booking: { scheduled_check_in: string | null; scheduled_check_out: string | null },
  now: number,
): { kind: BookingArrival; label: string } {
  const start = booking.scheduled_check_in ? Date.parse(booking.scheduled_check_in) : NaN;
  const end = booking.scheduled_check_out ? Date.parse(booking.scheduled_check_out) : NaN;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return { kind: 'verify', label: 'PERLU VERIFIKASI' };
  }
  if (now >= end) return { kind: 'action', label: 'PERLU TINDAKAN' };
  if (now < start) return { kind: 'upcoming', label: 'AKAN DATANG' };
  const minutesLate = Math.floor((now - start) / 60000);
  if (minutesLate < 1) return { kind: 'waiting', label: 'MENUNGGU CHECK-IN' };
  return { kind: 'late', label: `TERLAMBAT ${minutesLate} MENIT` };
}

function Halaman() {
  const paymentConfirmation = usePaymentConfirmation();
  const { bagian = 'semua', checkin: bookingToCheckIn, pindah: bookingToMove } = Route.useSearch();
  const cocokJadwal = (t: { scheduled_check_in: string | null }) => {
    if (bagian === 'semua') return true;
    if (!t.scheduled_check_in) return false;
    const k = kunciWib(0);
    const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t.scheduled_check_in));
    if (bagian === 'hari-ini') return d === k;
    if (bagian === 'besok') return d === kunciWib(1);
    return d >= kunciWib(2);
  };
  const [sekarang, setSekarang] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setSekarang(Date.now()), 30000);
    return () => clearInterval(interval);
  }, []);
  const [cari, setCari] = useState('');
  const [tanggalPilih, setTanggalPilih] = useState('');
  const [urut, setUrut] = useState<'dekat' | 'jauh'>('dekat');
  const { posisiKode } = usePeran();
  const readOnly = posisiKode === 'inspector';
  const canManageBooking = posisiKode === 'owner';

  const [open, setOpen] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const dashboardCheckInOpened = useRef<string | null>(null);
  const dashboardMoveOpened = useRef<string | null>(null);
  const [transferBookingId, setTransferBookingId] = useState('');
  const [transferTargetRoomId, setTransferTargetRoomId] = useState('');
  const [transferConfirmation, setTransferConfirmation] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferError, setTransferError] = useState('');
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferSuccess, setTransferSuccess] = useState<RoomTransferSuccess | null>(null);
  const [transferPaymentMethod, setTransferPaymentMethod] = useState<MetodePembayaran>('Cash');
  const [transferSecondMethod, setTransferSecondMethod] = useState<MetodePembayaran | ''>('');
  const [transferSplitAmount, setTransferSplitAmount] = useState('');
  const [transferRequestKey, setTransferRequestKey] = useState(() => crypto.randomUUID());
  const [transferComponentKeys, setTransferComponentKeys] = useState(() => [crypto.randomUUID(), crypto.randomUUID()]);
const [detailBookingId, setDetailBookingId] = useState('');
  const [paymentMethods, setPaymentMethods] = useState<MetodePembayaran[]>(['QRIS']);
  const [paymentAmounts, setPaymentAmounts] = useState<Partial<Record<MetodePembayaran, string>>>({ QRIS: '' });
  const [paymentIdempotencyKeys, setPaymentIdempotencyKeys] = useState<Partial<Record<MetodePembayaran, string>>>({ QRIS: crypto.randomUUID() });
  const [paymentRequestKey, setPaymentRequestKey] = useState(() => crypto.randomUUID());
  const [paymentRequestFingerprint, setPaymentRequestFingerprint] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [adminBookingId, setAdminBookingId] = useState('');
  const [historicalBookingId, setHistoricalBookingId] = useState('');
  const [adminAction, setAdminAction] = useState<'cancel' | 'reschedule'>('cancel');
  const [adminConfirmation, setAdminConfirmation] = useState('');
  const [adminReason, setAdminReason] = useState('');
  const [adminFutureAcknowledged, setAdminFutureAcknowledged] = useState(false);
  const [adminNewCheckIn, setAdminNewCheckIn] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [adminResult, setAdminResult] = useState('');

  const transactions = useTransaksiOperasional();
const payments = useTable('payments');
const guests = useTable('guests');
const rooms = useTable('rooms');
const roomTypes = useTable('room_types');
const packages = useTable('packages');
const packagePrices = useTable('package_room_type_prices');
const {
  sessionId: paymentSessionId,
  activeSession: activePaymentSession,
  needsAssistedContext,
  isTraining,
  loading: paymentSessionLoading,
  error: paymentSessionError,
} = useSesiKasKonteks();
  // UI-only quote. The locked server RPC recalculates the official charge.
  const canTransferBooking = !readOnly && !isTraining
    && ['owner', 'receptionist', 'supervisor'].includes(posisiKode ?? '');
  const transferBooking = transactions.rows.find(tx => tx.id === transferBookingId
    && (tx.status === 'booking' || tx.status === 'check_in'));
  const transferSourceRoom = rooms.rows.find(room => room.id === transferBooking?.room_id);
  const transferTargetRoom = rooms.rows.find(room => room.id === transferTargetRoomId);
  const transferOptions = useMemo(
    () => eligibleTransferRooms(transferBooking, rooms.rows, transactions.rows, sekarang),
    [transferBooking, rooms.rows, transactions.rows, sekarang],
  );
  const transferQuote = useMemo(() => {
    if (!transferBooking || !transferSourceRoom || !transferTargetRoom
      || !transferOptions.some(room => room.id === transferTargetRoom.id)) return null;
    const from = roomTypes.rows.find(t => t.id === transferSourceRoom.room_type_id)?.pricing_group as RoomPricingGroup | null | undefined;
    const to = roomTypes.rows.find(t => t.id === transferTargetRoom.room_type_id)?.pricing_group as RoomPricingGroup | null | undefined;
    const dayMode = transferBooking.day_mode;
    if (!from || !to || (dayMode !== 'weekday' && dayMode !== 'weekend')) return null;
    const rate = (group: string) => {
      const item = packagePrices.rows.find(p => p.package_id === transferBooking.package_id && p.pricing_group === group);
      return item ? Number(dayMode === 'weekday' ? item.weekday_price : item.weekend_price) : 0;
    };
    try {
      return roomTransferQuote({
        status: transferBooking.status as 'booking' | 'check_in',
        sourceGroup: from, targetGroup: to, sourceRate: rate(from), targetRate: rate(to),
      });
    } catch { return null; }
  }, [transferBooking, transferSourceRoom, transferTargetRoom, transferOptions, roomTypes.rows, packagePrices.rows]);

  const selectedBooking = transactions.rows.find(
    (item) => item.id === selectedBookingId,
  );

  const selectedLedger = useMemo(() => {
    return payments.rows
      .filter((payment) => payment.transaction_id === selectedBookingId);
  }, [payments.rows, selectedBookingId]);
  const selectedSummary = rincianPembayaranBooking(Number(selectedBooking?.price_snapshot ?? 0), selectedLedger);
  const selectedPaid = selectedSummary.sudahDibayar;
  const selectedArrival = selectedBooking ? bookingArrival(selectedBooking, sekarang) : null;

  const adminBooking = transactions.rows.find((item) => item.id === adminBookingId && item.status === 'booking');
  const adminBookingIsFuture = Boolean(adminBooking?.scheduled_check_in &&
    Date.parse(adminBooking.scheduled_check_in) > sekarang);
  // UX preflight mirrors the authoritative server cutoff; the RPC rechecks at write time.
  const adminRescheduleWindowClosed = isBookingRescheduleWindowClosed(adminBooking?.scheduled_check_in, sekarang);

  function openAdminBooking(transactionId: string) {
    if (!canManageBooking || adminBusy) return;
    const booking = transactions.rows.find((item) => item.id === transactionId && item.status === 'booking');
    if (!booking) return;
    setAdminBookingId(transactionId);
    setAdminAction('cancel');
    setAdminConfirmation('');
    setAdminReason('');
    setAdminFutureAcknowledged(false);
    setAdminNewCheckIn('');
    setAdminError('');
  }

  function closeAdminBooking() {
    if (adminBusy) return;
    setAdminBookingId('');
    setAdminError('');
  }

  async function applyAdminBooking() {
    if (!canManageBooking || adminBusy || !adminBooking) return;
    if (adminConfirmation !== adminBooking.transaction_number) {
      setAdminError('Ketik ulang nomor transaksi persis seperti yang tertera.');
      return;
    }
    if (adminReason.trim().length < 10 || adminReason.trim().length > 500) {
      setAdminError('Alasan wajib antara 10 sampai 500 karakter.');
      return;
    }
    if (adminAction === 'cancel' && adminBookingIsFuture && !adminFutureAcknowledged) {
      setAdminError('Booking masa depan memerlukan konfirmasi khusus Owner.');
      return;
    }
    let proposedTime: string | undefined;
    if (adminAction === 'reschedule') {
      // Always use a fresh clock before the RPC; never trust stale timer or disabled button.
      if (isBookingRescheduleWindowClosed(adminBooking.scheduled_check_in, Date.now())) {
        setAdminError('Batas perubahan jadwal sudah lewat: maksimal 2 jam sebelum Check-in lama.');
        return;
      }
      const candidate = new Date(adminNewCheckIn + '+07:00');
      if (!adminNewCheckIn || !Number.isFinite(candidate.getTime())) {
        setAdminError('Isi tanggal dan jam baru dalam WIB.');
        return;
      }
      if (isNewBookingCheckInTooNear(candidate.getTime(), Date.now())) {
        setAdminError('Jadwal baru harus minimal 2 jam dari waktu sekarang.');
        return;
      }
      proposedTime = candidate.toISOString();
    }
    setAdminBusy(true);
    setAdminError('');
    const { data, error } = adminAction === 'cancel'
      ? await rpc('cancel_booking_owner', {
          _transaction_id: adminBooking.id,
          _confirmation: adminConfirmation,
          _reason: adminReason.trim(),
          _ack_future: adminFutureAcknowledged,
        })
      : await rpc('reschedule_booking_owner', {
          _transaction_id: adminBooking.id,
          _confirmation: adminConfirmation,
          _new_scheduled_check_in: proposedTime,
          _reason: adminReason.trim(),
        });
    if (error) {
      setAdminError(error.message);
      setAdminBusy(false);
      return;
    }
    try {
      await Promise.all([transactions.refresh(), payments.refresh(), rooms.refresh()]);
      setAdminResult(data === 'ALREADY_CANCELLED'
        ? 'Booking sebelumnya sudah dibatalkan. Tidak ada perubahan keuangan.'
        : data === 'NO_CHANGE'
          ? 'Jadwal Booking tidak berubah.'
          : adminAction === 'cancel'
            ? 'Booking dibatalkan secara administratif. DP/pelunasan dan riwayat keuangan tetap tersimpan.'
            : 'Jadwal Booking berhasil diubah dan dicatat dalam audit.');
      setAdminBookingId('');
    } catch (refreshError) {
      setAdminError(refreshError instanceof Error ? refreshError.message : 'Perubahan tersimpan, tetapi pembaruan daftar gagal.');
    } finally {
      setAdminBusy(false);
    }
  }

  const selectedTotal = selectedSummary.totalTagihan;
  const selectedRemaining = selectedSummary.sisa;

  function totalPaid(transactionId: string) {
    return payments.rows
      .filter((payment) => payment.transaction_id === transactionId)
      .reduce((total, payment) => total + Number(payment.amount), 0);
  }

  function resetTransferRequest() {
    setTransferRequestKey(crypto.randomUUID());
    setTransferComponentKeys([crypto.randomUUID(), crypto.randomUUID()]);
  }
  function openRoomTransfer(transactionId: string) {
    if (!canTransferBooking || transferBusy || rooms.loading || transactions.loading || rooms.error || transactions.error) return;
    const tx = transactions.rows.find(item => item.id === transactionId
      && (item.status === 'booking' || item.status === 'check_in'));
    if (!tx || (tx.status === 'booking'
      && (!tx.scheduled_check_in || !tx.scheduled_check_out || Date.parse(tx.scheduled_check_out) <= Date.now()))
      || (tx.status === 'check_in' && (!tx.ends_at || Date.parse(tx.ends_at) <= Date.now()))) return;
    setTransferSuccess(null);
    setTransferBookingId(tx.id);
    setTransferTargetRoomId('');
    setTransferConfirmation('');
    setTransferReason('');
    setTransferPaymentMethod('Cash');
    setTransferSecondMethod('');
    setTransferSplitAmount('');
    resetTransferRequest();
    setTransferError('');
  }
  function closeRoomTransfer() {
    if (transferBusy) return;
    setTransferBookingId('');
    setTransferError('');
  }
  async function confirmRoomTransfer() {
    if (!canTransferBooking || !transferBooking || !transferQuote || transferBusy) return;
    if (transferConfirmation !== transferBooking.transaction_number) {
      setTransferError('Ketik ulang nomor transaksi yang sama untuk mengonfirmasi.');
      return;
    }
    const destination = transferOptions.find(room => room.id === transferTargetRoomId);
    if (!destination || packagePrices.error || packagePrices.loading) {
      setTransferError('Kamar atau tarif tujuan belum dapat diverifikasi.');
      return;
    }
    if (transferReason.trim().length < 10 || transferReason.trim().length > 500) {
      setTransferError('Alasan pemindahan wajib 10–500 karakter.');
      return;
    }
    const fee = transferQuote.charge;
    if (fee > 0 && (!paymentSessionId || paymentSessionLoading || paymentSessionError || needsAssistedContext)) {
      setTransferError(paymentSessionError || 'Sesi kas operator harus aktif untuk menerima biaya pindah kamar.');
      return;
    }
    const paymentsToRecord = fee === 0 ? []
      : transferSecondMethod
        ? [
          {method: transferPaymentMethod, amount: Number(transferSplitAmount), idempotency_key: transferComponentKeys[0]},
          {method: transferSecondMethod, amount: fee - Number(transferSplitAmount), idempotency_key: transferComponentKeys[1]},
        ]
        : [{method: transferPaymentMethod, amount: fee, idempotency_key: transferComponentKeys[0]}];
    if (paymentsToRecord.some(p => !Number.isSafeInteger(p.amount) || p.amount <= 0)
      || (transferSecondMethod && transferSecondMethod === transferPaymentMethod)) {
      setTransferError('Pembagian pembayaran harus positif dan menggunakan dua metode berbeda.');
      return;
    }
    setTransferBusy(true);
    setTransferError('');
    const oldRoom = transferSourceRoom?.room_number ?? '—';
    try {
      // Legacy same-type, no-fee Booking may continue on its audited RPC.
      const legacy = transferBooking.status === 'booking' && fee === 0
        && transferSourceRoom?.room_type_id === destination.room_type_id;
      const {error} = legacy
        ? await rpc('reassign_booking_room', {
          _transaction_id: transferBooking.id, _target_room_id: transferTargetRoomId,
          _confirmation: transferConfirmation, _reason: transferReason.trim(),
        })
        : await rpc('transfer_room_with_charge', {
          _transaction_id: transferBooking.id, _target_room_id: transferTargetRoomId,
          _confirmation: transferConfirmation, _reason: transferReason.trim(),
          _expected_charge: fee, _payments: paymentsToRecord,
          _session_id: fee > 0 ? paymentSessionId : null,
          _request_idempotency_key: transferRequestKey,
        });
      if (error) {
        setTransferError(error.message);
        if (error.message.includes('biaya telah berubah')) void packagePrices.refresh();
        return;
      }
      // The official RPC committed the move. Show the premium success popup
      // even if an unrelated refetch fails; never retry the transfer/payment.
      const movedNumber = transferBooking.transaction_number;
      setTransferBookingId('');
      setTransferSuccess({
        transactionNumber: movedNumber,
        sourceRoomNumber: oldRoom,
        destinationRoomNumber: destination.room_number,
        charge: fee,
        mode: transferBooking.status === 'booking' ? 'booking' : 'check_in',
      });
      const updated = await Promise.allSettled([transactions.refresh(), rooms.refresh(), payments.refresh()]);
      if (updated.some(result => result.status === 'rejected')) {
        setTransferSuccess(current => current?.transactionNumber === movedNumber
          ? { ...current, refreshFailed: true } : current);
      }
    } catch (error) {
      setTransferError(error instanceof Error ? error.message : 'Pindah kamar tidak dapat diselesaikan.');
    } finally {
      setTransferBusy(false);
    }
  }

  // Dashboard deep-link only opens a dialog. Never mutate a Booking by navigation.
  useEffect(() => {
    if (!bookingToMove || !canTransferBooking || transactions.loading || transactions.error
        || rooms.loading || rooms.error || dashboardMoveOpened.current === bookingToMove) return;
    const tx = transactions.rows.find(item => item.id === bookingToMove
      && (item.status === 'booking' || item.status === 'check_in'));
    if (!tx) return;
    dashboardMoveOpened.current = bookingToMove;
    openRoomTransfer(tx.id);
  }, [bookingToMove, canTransferBooking, transactions.loading, transactions.error,
      transactions.rows, rooms.loading, rooms.error, openRoomTransfer]);

  function openCheckIn(transactionId: string) {
    const transaction = transactions.rows.find(
      (item) => item.id === transactionId,
    );
    // Protect against a stale list/timer: expired or incomplete bookings must
    // not start a payment flow that the existing backend will reject.
    if (!transaction || transaction.status !== 'booking' || readOnly || payments.loading || payments.error) return;
    const arrival = bookingArrival(transaction, Date.now());
    if (arrival.kind === 'action' || arrival.kind === 'verify') return;

    const paid = totalPaid(transactionId);
    const total = Number(transaction?.price_snapshot ?? 0);
    const remaining = Math.max(total - paid, 0);

    setSelectedBookingId(transactionId);
    setPaymentMethods(['QRIS']);
    setPaymentAmounts({ QRIS: remaining > 0 ? String(remaining) : '' });
    setPaymentIdempotencyKeys({ QRIS: crypto.randomUUID() });
    setPaymentRequestKey(crypto.randomUUID());
    setPaymentRequestFingerprint('');
    setMessage('');
  }

  // Dashboard opens the existing Booking modal, never performs check-in automatically.
  // Payment and operator confirmation remain inside the normal secured flow.
  useEffect(() => {
    if (!bookingToCheckIn || readOnly || transactions.loading || transactions.error ||
        payments.loading || payments.error ||
        dashboardCheckInOpened.current === bookingToCheckIn) return;
    const booking = transactions.rows.find(item => item.id === bookingToCheckIn && item.status === 'booking');
    if (!booking) return;
    dashboardCheckInOpened.current = bookingToCheckIn;
    openCheckIn(booking.id);
  }, [bookingToCheckIn, readOnly, transactions.loading, transactions.error, transactions.rows, payments.loading, payments.error, openCheckIn]);

  function closeCheckIn() {
    if (busy) return;

    setSelectedBookingId('');
    setPaymentAmounts({ QRIS: '' });
    setPaymentMethods(['QRIS']);
    setPaymentRequestFingerprint('');
    setMessage('');
  }

async function recordPayment() {
  if (!selectedBooking || selectedRemaining <= 0) return;
  const arrival = bookingArrival(selectedBooking, Date.now());
  if (arrival.kind === 'action' || arrival.kind === 'verify') {
    setMessage('Jadwal Booking kedaluwarsa atau belum lengkap. Periksa detail sebelum menerima pembayaran.');
    return;
  }

  setMessage('');
  setBusy(true);

  try {
    if (paymentMethods.length > 1 && !featureFlags.combinedPayment) {
      setMessage('Pembayaran gabungan belum diaktifkan. Pilih satu metode pembayaran sampai backend siap.');
      return;
    }
    const amounts = paymentMethods.map((method) => Number(paymentAmounts[method] ?? 0));
    const amount = amounts.reduce((sum, value) => sum + value, 0);
    if (amounts.some((value) => !Number.isFinite(value) || value <= 0) || amount > selectedRemaining) {
      setMessage('Setiap nominal harus positif dan total tidak boleh melebihi sisa tagihan.');
      return;
    }

    if (paymentSessionLoading || paymentSessionError) {
      setMessage(paymentSessionError || 'Sesi kas masih dimuat. Coba lagi sebentar.');
      return;
    }

    if (!paymentSessionId || needsAssistedContext) {
      setMessage(needsAssistedContext
        ? 'Pilih sesi bantuan aktif di halaman Keuangan sebelum mencatat pembayaran.'
        : 'Buka sesi kas aktif sebelum mencatat pembayaran.');
      return;
    }

    const requestFingerprint = JSON.stringify({
      transactionId: selectedBooking.id,
      payments: paymentMethods.map((method) => ({ method, amount: Number(paymentAmounts[method]) || 0 })),
      sessionId: paymentSessionId,
    });
    const requestKey = paymentRequestFingerprint && paymentRequestFingerprint !== requestFingerprint
      ? crypto.randomUUID()
      : paymentRequestKey;
    const componentKeys = { ...paymentIdempotencyKeys };
    if (paymentRequestFingerprint && paymentRequestFingerprint !== requestFingerprint) {
      paymentMethods.forEach((method) => { componentKeys[method] = crypto.randomUUID(); });
    }
    setPaymentRequestKey(requestKey);
    setPaymentRequestFingerprint(requestFingerprint);
    setPaymentIdempotencyKeys(componentKeys);

    const combinedArgs = {
      _transaction_id: selectedBooking.id,
      _payments: paymentMethods.map((method) => ({
        method,
        amount: Number(paymentAmounts[method]),
        idempotency_key: componentKeys[method],
      })) as CombinedPaymentComponent[],
      _request_idempotency_key: requestKey,
      _request_fingerprint: requestFingerprint,
      _session_id: paymentSessionId,
    };
    const primaryMethod = paymentMethods[0] ?? 'QRIS';
    const combined = shouldUseCombinedPayment(paymentMethods.length, featureFlags.combinedPayment);
    const { error: paymentError } = combined
      ? await (isTraining ? recordTrainingTransactionPaymentCombined(combinedArgs) : recordTransactionPaymentCombined(combinedArgs))
      : await rpc(
          isTraining ? 'record_training_transaction_payment' : 'record_transaction_payment',
          {
            _transaction_id: selectedBooking.id,
            _amount: amount,
            _method: primaryMethod,
            _idempotency_key: componentKeys[primaryMethod] ?? crypto.randomUUID(),
            _session_id: paymentSessionId,
          },
        );

    if (paymentError) {
      setMessage(paymentError.message);
      return;
    }

    const remaining = selectedRemaining - amount;
    setPaymentIdempotencyKeys({ QRIS: crypto.randomUUID() });
    setPaymentRequestKey(crypto.randomUUID());
    setPaymentRequestFingerprint('');
    await payments.refresh();
    setPaymentMethods(['QRIS']);
    setPaymentAmounts({ QRIS: remaining > 0 ? String(remaining) : '' });
    setMessage(
      remaining > 0
        ? 'Pembayaran tercatat. Masih ada sisa ' + rupiah(remaining) + '.'
        : 'Pembayaran tercatat. Transaksi sudah lunas.',
    );
  } finally {
    setBusy(false);
  }
}
async function finishCheckIn() {
  if (!selectedBooking) return;
  const arrival = bookingArrival(selectedBooking, Date.now());
  if (arrival.kind === 'action' || arrival.kind === 'verify') {
    setMessage('Jadwal Booking kedaluwarsa atau belum lengkap. Check-in tidak dapat dilanjutkan.');
    return;
  }

  setMessage('');

  if (selectedRemaining > 0) {
    setMessage(
      `Check-in belum dapat dilakukan. Masih ada sisa pembayaran ${rupiah(selectedRemaining)}.`,
    );
    return;
  }

  setBusy(true);

  try {
    const { data: checkedInNumber, error: checkInError } = await rpc(
      isTraining ? 'check_in_training_booking' : 'check_in_booking',
      isTraining
        ? { _transaction_id: selectedBooking.id, _session_id: paymentSessionId }
        : { _transaction_id: selectedBooking.id },
    );

    if (checkInError) {
      setMessage(checkInError.message);
      return;
    }

    // Headless success state for Stage B. Read back the SAME transaction after the RPC;
    // optional document failures never retry check-in or create financial records.
    void paymentConfirmation.captureCheckInSuccess({
      transactionId: selectedBooking.id,
      transactionNumber: String(checkedInNumber ?? selectedBooking.transaction_number),
    });

    await Promise.all([
      transactions.refresh(),
      payments.refresh(),
      rooms.refresh(),
    ]);

    setSelectedBookingId('');
    setPaymentAmounts({ QRIS: '' });
    setMessage('');
  } finally {
    setBusy(false);
  }
}
function tanggalWib(value: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}

function judulTanggal(value: string) {
  const tanggal = new Date(value);

  const tanggalBooking = tanggalWib(value);
  const hariIni = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const besokDate = new Date();
  besokDate.setDate(besokDate.getDate() + 1);

  const besok = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(besokDate);

  const lengkap = tanggal.toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  if (tanggalBooking === hariIni) {
    return `Hari ini · ${lengkap}`;
  }

  if (tanggalBooking === besok) {
    return `Besok · ${lengkap}`;
  }

  return lengkap;
}
  function baris(isi: typeof transactions.rows) {
  // Booking page must never display already checked-in, finished or cancelled stays.
  const sorted = isi.filter((booking) => booking.status === 'booking').sort((a, b) => {
    const waktuA = new Date(
      a.scheduled_check_in ?? a.created_at,
    ).getTime();

    const waktuB = new Date(
      b.scheduled_check_in ?? b.created_at,
    ).getTime();

    if (waktuA !== waktuB) {
      return urut === 'dekat' ? waktuA - waktuB : waktuB - waktuA;
    }

    return a.transaction_number.localeCompare(b.transaction_number);
  });

  const groups = sorted.reduce<
    Array<{
      dateKey: string;
      dateValue: string;
      bookings: typeof transactions.rows;
    }>
  >((hasil, booking) => {
    const dateValue =
      booking.scheduled_check_in ?? booking.created_at;

    const dateKey = tanggalWib(dateValue);
    const group = hasil.find((item) => item.dateKey === dateKey);

    if (group) {
      group.bookings.push(booking);
    } else {
      hasil.push({
        dateKey,
        dateValue,
        bookings: [booking],
      });
    }

    return hasil;
  }, []);

  if (groups.length === 0) {
    return <p className="bk-empty tx-panel rounded-lg border border-gold/15 px-4 py-6 text-center text-sm text-muted-foreground">Tidak ada data.</p>;
  }

  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <section key={group.dateKey} className="bk-date-section tx-panel tx-day">
          <p className="bk-date-heading mb-2 flex items-center gap-2 text-sm font-bold capitalize">
            <CalendarDays className="size-3.5 text-foreground/80" />
            {judulTanggal(group.dateValue)} · {group.bookings.length} kamar
          </p>

          <div className="bk-card-list" role="list" aria-label={'Daftar Booking ' + group.dateKey}>
            {group.bookings.map((booking) => {
              const guest = guests.rows.find((item) => item.id === booking.guest_id);
              const room = rooms.rows.find((item) => item.id === booking.room_id);
              const roomType = roomTypes.rows.find((item) => item.id === room?.room_type_id);
              const packageItem = packages.rows.find((item) => item.id === booking.package_id);
              const phoneLast4 = guest?.phone ? guest.phone.replace(/\D/g, '').slice(-4) : '';
              const tgl = (v?: string | null) => v ? new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',year:'numeric'}).format(new Date(v)) : '—';
              const jam = (v?: string | null) => v ? new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v)).replace('.',':') : '—';
              const arrival = bookingArrival(booking, sekarang);
              const statusLabel = booking.status === 'booking' ? arrival.label : booking.status === 'check_in' ? 'CHECK-IN' : booking.status === 'check_out' ? 'SELESAI' : 'DIBATALKAN';
              const statusMode = booking.status === 'booking' ? arrival.kind : booking.status;
              const checkInTime = booking.status === 'booking' ? booking.scheduled_check_in : booking.started_at;
              const checkOutTime = booking.status === 'booking' ? booking.scheduled_check_out : booking.status === 'check_out' ? booking.checked_out_at : booking.ends_at;
              const paymentInfo = ringkasanMetodeBooking?.[booking.id];
              const dibayar = paymentInfo?.total ?? 0;
              const sisa = booking.price_snapshot === null ? null : Math.max(0,Number(booking.price_snapshot)-dibayar);
              const hubungi = () => {
                if (!guest?.phone) return;
                const formatJadwal = (value: string | null) => {
                  if (!value) return '—';
                  return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
                    .format(new Date(value)).replace(' pukul ', ', ');
                };
                const pesan = `Halo Kak ${guest.full_name}, kami dari Baturaden 25 Homestay.
Kami mengingatkan reservasi Anda:
Room: ${(roomType?.name ?? '—').toUpperCase()} · ${room?.room_number ?? '—'}
Paket: ${kodePaket(packageItem?.name)}
Check-in: ${formatJadwal(booking.scheduled_check_in)}
Check-out: ${formatJadwal(booking.scheduled_check_out)}
No. Transaksi: ${booking.transaction_number}
Terima kasih.`;
                openWhatsApp(guest.phone, pesan);
              };



              return <article key={booking.id} role="listitem" className="bk-booking-card" data-mode={statusMode} data-status={booking.status}>
                <div className="bk-card-top">
                  <div className="bk-card-room">
                    <span className="bk-card-room-number" aria-label={'Kamar ' + (room?.room_number ?? 'belum tercatat')}>{room?.room_number ?? '—'}</span>
                    <div className="bk-card-room-description"><span className="bk-card-label">TIPE KAMAR</span><strong>{roomType?.name ?? 'Tipe belum tercatat'}</strong></div>
                  </div>
                  <div className="bk-card-top-right">
                    <div className="bk-card-package"><span className="bk-card-label">PAKET</span><strong>{kodePaket(packageItem?.name)}</strong><small>{packageItem?.name ?? '—'}</small></div>
                    <span className="bk-status-pill" data-mode={statusMode} data-status={booking.status}><i aria-hidden="true"/>{statusLabel}</span>
                  </div>
                </div>
                <div className="bk-card-guest-line">
                  <div className="bk-card-guest"><span className="bk-card-label">NAMA TAMU</span><strong>{guest?.full_name ?? 'Tamu'}</strong><small>WhatsApp · {phoneLast4 || '—'}</small></div>
                  <div className="bk-card-number"><span className="bk-card-label">ID TRANSAKSI</span>
                    <button type="button" className="tx-trx-link" title={'Lihat detail ' + booking.transaction_number}
                      aria-label={'Lihat detail transaksi ' + booking.transaction_number}
                      onClick={() => setDetailBookingId(booking.id)}>{booking.transaction_number}</button>
                  </div>
                </div>
                <div className="bk-card-schedule" aria-label="Jadwal Booking dalam WIB">
                  <div className="bk-card-schedule-cell"><span className="bk-card-label">CHECK-IN · WIB</span><div className="bk-card-time"><strong>{jam(checkInTime)}</strong><span>{tgl(checkInTime)}</span></div><small>Jadwal kedatangan</small></div>
                  <div className="bk-card-schedule-cell"><span className="bk-card-label">CHECK-OUT · WIB</span><div className="bk-card-time"><strong>{jam(checkOutTime)}</strong><span>{tgl(checkOutTime)}</span></div><small>Jadwal kepulangan</small></div>
                </div>
                <div className="bk-card-money">
                  <div className="bk-card-money-title"><strong>Rincian Pembayaran</strong><span>DP dan pelunasan yang sudah tercatat</span></div>
                  <div className="bk-card-money-grid">
                    <div className="bk-card-money-item"><span className="bk-card-label">TOTAL TAGIHAN</span><strong>{booking.price_snapshot === null ? '—' : rupiah(Number(booking.price_snapshot))}</strong></div>
                    {payments.error ? <p className="bk-card-payment-message" role="alert">Data pembayaran tidak tersedia.</p>
                    : payments.loading ? <p className="bk-card-payment-message" role="status">Memuat pembayaran…</p>
                    : !ringkasanMetodeBooking ? <p className="bk-card-payment-message" role="alert">Pembayaran belum dapat diverifikasi.</p>
                    : <>
                      <div className="bk-card-money-item"><span className="bk-card-label">METODE</span><strong className="tx-payment-method">{paymentInfo?.label ?? 'BELUM BAYAR'}</strong></div>
                      <div className="bk-card-money-item"><span className="bk-card-label">SUDAH DITERIMA</span><strong>{rupiah(dibayar)}</strong></div>
                      <div className="bk-card-money-item bk-card-money-due" data-paid={sisa === 0}><span className="bk-card-label">SISA TAGIHAN</span><strong>{sisa === null ? '—' : rupiah(sisa)}</strong></div>
                    </>}
                  </div>
                </div>
                <div className="bk-card-footer">
                  <span className="bk-card-actions-label">AKSI BOOKING</span>
                  <div className="bk-actions" role="group" aria-label={'Aksi Booking ' + booking.transaction_number}>
                    {booking.status === 'booking' && !readOnly && <>
                      <button type="button" className="bk-action bk-action-whatsapp" title="Hubungi melalui WhatsApp"
                        aria-label={'Hubungi ' + booking.transaction_number} disabled={!guest?.phone} onClick={hubungi}><Phone className="size-4" aria-hidden="true"/>WhatsApp</button>
                      <button type="button" className="bk-action bk-action-transfer"
                        disabled={!canTransferBooking || rooms.loading || Boolean(rooms.error) || arrival.kind === 'action' || arrival.kind === 'verify'}
                        title={canTransferBooking ? 'Pindahkan Booking ke kamar READY bertipe sama' : 'Akses pindah kamar tidak tersedia'}
                        onClick={() => openRoomTransfer(booking.id)}><ArrowLeftRight className="size-4" aria-hidden="true"/>Pindah Kamar</button>
                      {arrival.kind !== 'action' && arrival.kind !== 'verify' && <button type="button" className="bk-action bk-action-checkin"
                        disabled={payments.loading || Boolean(payments.error)}
                        title={payments.error ? 'Pembayaran belum dapat diverifikasi' : payments.loading ? 'Memverifikasi pembayaran' : 'Check-in Booking'}
                        onClick={() => openCheckIn(booking.id)}><Circle className="size-3" aria-hidden="true"/>Check-in</button>}
                    </>}
                    {canManageBooking && booking.status === 'booking' && <button type="button" className="bk-action bk-action-manage" title="Kelola Booking"
                      aria-label={'Kelola Booking ' + booking.transaction_number}
                      onClick={() => openAdminBooking(booking.id)}><Settings2 className="size-4" aria-hidden="true"/>Kelola</button>}
                    {canManageBooking && booking.status === 'booking' && booking.scheduled_check_out && Date.parse(booking.scheduled_check_out) <= sekarang && <button type="button" className="bk-action bk-action-historical"
                      title="Koreksi historis hanya jika tamu benar-benar sudah Check-out"
                      onClick={() => setHistoricalBookingId(booking.id)}><History className="size-4" aria-hidden="true"/>Selesaikan Historis</button>}
                    <button type="button" className="bk-action bk-action-detail" title="Lihat Detail"
                      aria-label={'Lihat detail Booking ' + booking.transaction_number}
                      onClick={() => setDetailBookingId(booking.id)}><Eye className="size-4" aria-hidden="true"/>Detail</button>
                  </div>
                </div>
              </article>;
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

  const cocokFilter = (t: (typeof transactions.rows)[number]) => {
    if (tanggalPilih && tanggalWib(t.scheduled_check_in ?? t.created_at) !== tanggalPilih) return false;
    const q = cari.trim().toLowerCase();
    if (!q) return true;
    const g = guests.rows.find((x) => x.id === t.guest_id);
    const r = rooms.rows.find((x) => x.id === t.room_id);
    return [t.transaction_number, g?.full_name, g?.phone, r?.room_number].some((v) => String(v ?? '').toLowerCase().includes(q));
  };
  const bookingTerfilter = transactions.rows.filter((b) => b.status === 'booking' && cocokJadwal(b) && cocokFilter(b));
  const akanDatang = bookingTerfilter.filter((b) => {
    const kind = bookingArrival(b, sekarang).kind;
    return kind === 'upcoming' || kind === 'waiting';
  });
  const perluTindakan = bookingTerfilter.filter((b) => {
    const kind = bookingArrival(b, sekarang).kind;
    return kind === 'late' || kind === 'action' || kind === 'verify';
  });
  // Once Check-in, Check-out or Cancelled, the transaction belongs in Daftar Transaksi,
  // never in the Booking list. Expired still-booked transactions remain Perlu Tindakan.
  // Read-only payments belonging to currently displayed Bookings, not all history.
  const tampilBookingIds = [...akanDatang, ...perluTindakan].map((booking) => booking.id);
  let ringkasanMetodeBooking: ReturnType<typeof summarizeTransactionPayments> | null = null;
  let totalPembayaranBooking: ReturnType<typeof totalVisibleTransactionPayments> | null = null;
  // useTable uses the default PostgREST page (1,000 rows); never show partial money as totals.
  const dataLedgerBelumLengkap = payments.rows.length >= 1000 || transactions.rows.length >= 1000;
  if (!payments.loading && !payments.error && !dataLedgerBelumLengkap) {
    try {
      const ids = new Set(tampilBookingIds);
      ringkasanMetodeBooking = summarizeTransactionPayments(payments.rows.filter((p) => ids.has(p.transaction_id)));
      totalPembayaranBooking = totalVisibleTransactionPayments(tampilBookingIds, ringkasanMetodeBooking);
    } catch {
      // Never silently display an incorrect financial amount.
      ringkasanMetodeBooking = null;
      totalPembayaranBooking = null;
    }
  }

  return (
  <>
    <DialogCheckInBerhasil hook={paymentConfirmation} />
    {detailBookingId && (
      <DetailTransaksi
        transactionId={detailBookingId}
        onClose={() => setDetailBookingId('')}
      />
    )}

    <Kerangka
      judul="Booking"
      keterangan="Kelola reservasi dan kedatangan tamu"
      aksi={
        !readOnly && (
          <Button
            className="h-11 rounded-full bg-gradient-to-b from-[oklch(0.86_0.11_82)] to-[oklch(0.66_0.12_74)] px-5 text-navy-deep shadow-[0_10px_24px_-14px_var(--gold)] transition hover:brightness-105"
            onClick={() => setOpen(true)}
          >
            <CalendarPlus className="mr-2 h-4 w-4" />
            Reservasi Baru
          </Button>
        )
      }
    >
      <div className="tx-warm tx-table-page bk-table-page">
      {adminResult && <p role="status" className="mb-3 rounded-xl border border-gold/30 bg-[#F7F6F3] px-4 py-3 text-sm text-foreground">{adminResult}</p>}
      <ManualWhatsAppReminders
        transactions={transactions.rows}
        guests={guests.rows}
        rooms={rooms.rows}
        roomTypes={roomTypes.rows}
        nowMs={sekarang}
      />
      {transactions.error && (
        <p role="alert">{transactions.error}</p>
      )}

      {payments.error && (
        <p role="alert">{payments.error}</p>
      )}

      <div className="bk-filter tx-panel tx-filter mb-4 grid gap-2.5 md:grid-cols-[minmax(0,1fr)_200px_220px]">
        <label className="bk-filter-field flex h-10 items-center gap-2.5 rounded-lg border border-gold/25 px-3">
          <Search className="size-3.5 shrink-0 text-gold" />
          <input
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            placeholder="Cari nomor transaksi, nama tamu, atau nomor kamar..."
            className="h-full w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </label>
        <label className="bk-filter-field flex h-10 items-center gap-2.5 rounded-lg border border-gold/25 px-3">
          <CalendarDays className="size-3.5 shrink-0 text-gold" />
          <input
            type="date"
            aria-label="Pilih Tanggal"
            value={tanggalPilih}
            onChange={(e) => setTanggalPilih(e.target.value)}
            className="h-full w-full bg-transparent text-sm outline-none [color-scheme:light]"
          />
        </label>
        <label className="bk-filter-field flex h-10 items-center gap-2.5 rounded-lg border border-gold/25 px-3">
          <ArrowUpDown className="size-3.5 shrink-0 text-gold" />
          <select
            aria-label="Urutkan"
            value={urut}
            onChange={(e) => setUrut(e.target.value as 'dekat' | 'jauh')}
            className="h-full w-full bg-transparent text-sm outline-none [&>option]:bg-white"
          >
            <option value="dekat">Urutkan: Tanggal (Terdekat)</option>
            <option value="jauh">Urutkan: Tanggal (Terjauh)</option>
          </select>
        </label>
      </div>

      <JudulJumlah label="Akan Datang / Menunggu Check-in" jumlah={akanDatang.length} />
      {baris(akanDatang)}

      <div className="mt-8">
        <JudulJumlah label="Perlu Tindakan" jumlah={perluTindakan.length} />
      </div>
      {baris(perluTindakan)}

      {tampilBookingIds.length > 0 && <section className="tx-payments-summary tx-panel bk-payment-summary mt-4" aria-labelledby="bk-payment-summary-title">
        <div className="tx-payments-summary-header"><div>
          <h3 id="bk-payment-summary-title">Total Pembayaran Booking</h3>
          <p>Untuk {tampilBookingIds.length} transaksi Booking yang ditampilkan</p>
        </div></div>
        {payments.error || (!payments.loading && !totalPembayaranBooking)
          ? <p role="alert" className="tx-payments-summary-message">Ringkasan pembayaran belum dapat diverifikasi lengkap. Gunakan rincian Keuangan untuk rekonsiliasi.</p>
          : !totalPembayaranBooking ? <p role="status" className="tx-payments-summary-message">Memuat total pembayaran…</p>
          : <div className="tx-payments-summary-grid">
            <div className="tx-payments-summary-metric tx-payments-cash"><span>CASH</span><strong>{rupiah(totalPembayaranBooking.cash)}</strong></div>
            <div className="tx-payments-summary-metric tx-payments-qris"><span>QRIS</span><strong>{rupiah(totalPembayaranBooking.qris)}</strong></div>
            {totalPembayaranBooking.transfer > 0 && <div className="tx-payments-summary-metric tx-payments-transfer"><span>TRANSFER</span><strong>{rupiah(totalPembayaranBooking.transfer)}</strong></div>}
            <div className="tx-payments-summary-metric tx-payments-grand"><span>TOTAL</span><strong>{rupiah(totalPembayaranBooking.total)}</strong></div>
          </div>}
        <p className="tx-payments-summary-note">Hanya pembayaran (DP dan pelunasan) milik transaksi Booking yang terlihat sesuai filter. Bukan penerimaan sesi kas atau omzet harian.</p>
      </section>}
      </div>

      {transferBooking && canTransferBooking && (
        <div className="fixed inset-0 z-[75] grid place-items-center bg-navy-deep/80 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label="Pindah Kamar"
            className="extra-guest-reference transfer-room-reference w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border p-5 shadow-2xl"
            style={{maxHeight:'90dvh'}}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="extra-guest-heading">Pindah Kamar {transferBooking.status === 'booking' ? 'Booking' : 'Saat Menginap'}</h2>
                <p className="extra-guest-subtitle">{transferBooking.transaction_number} · Kamar {transferSourceRoom?.room_number ?? '—'}</p>
              </div>
              <Button type="button" variant="outline" size="icon" className="extra-guest-close" onClick={closeRoomTransfer} disabled={transferBusy} aria-label="Tutup pemindahan"><X className="size-4"/></Button>
            </div>
            <p className="transfer-room-note">
              Tujuan wajib READY dan bebas bentrok. Tarif dihitung dari paket dan kategori hari transaksi.
              Kamar serta pembayaran lama tidak dihapus. {transferBooking.status === 'booking' ? 'Biaya mengikuti aturan sebelum Check-in.' : 'Kamar asal menjadi kotor untuk Housekeeping setelah pindah berhasil.'}
            </p>
            <label className="extra-guest-field-label">Kamar tujuan
              <select value={transferTargetRoomId} className="extra-guest-input mt-1 h-11 px-3 normal-case"
                disabled={transferBusy || rooms.loading || transactions.loading || packagePrices.loading}
                onChange={e=>{setTransferTargetRoomId(e.target.value);setTransferError('');setTransferSplitAmount('');resetTransferRequest();}}>
                <option value="">Pilih kamar READY</option>
                {transferOptions.map(room=><option key={room.id} value={room.id}>
                  Kamar {room.room_number} · {roomTypes.rows.find(t=>t.id===room.room_type_id)?.name ?? 'Tipe tidak dikenal'}
                </option>)}
              </select>
            </label>
            {(rooms.error || transactions.error || packagePrices.error) && (
              <p role="alert" className="text-xs font-bold text-red-700">Kamar, transaksi, atau katalog harga gagal dimuat. Pemindahan dinonaktifkan.</p>
            )}
            {transferTargetRoomId && !transferQuote && <p role="alert" className="text-xs font-bold text-red-700">Tarif resmi tujuan belum dapat diverifikasi.</p>}
            {!rooms.loading && !transactions.loading && transferOptions.length===0 && <p className="text-xs text-amber-900">Tidak ada kamar READY yang sesuai jadwal.</p>}
            {transferQuote && (
              <dl className="extra-guest-summary transfer-room-pricing space-y-2 rounded-xl border p-3">
                <div className="flex justify-between gap-2"><dt>Administrasi pindah kamar</dt><dd className="font-bold">{rupiah(transferQuote.administrationFee)}</dd></div>
                <div className="mt-1 flex justify-between gap-2"><dt>Selisih naik tipe</dt><dd className="font-bold">{rupiah(transferQuote.priceDifference)}</dd></div>
                <div className="extra-guest-total mt-2 flex justify-between gap-2 border-t px-2 py-2"><dt>Total Tambahan</dt><dd>{rupiah(transferQuote.charge)}</dd></div>
                {transferQuote.direction === 'down' && <p className="extra-guest-note mt-2">Turun tipe tidak mengurangi tagihan tipe awal dan tidak ada refund.</p>}
              </dl>
            )}
            {transferQuote && transferQuote.charge > 0 && (
              <div className="extra-guest-payment transfer-room-payment space-y-3 rounded-xl border p-3">
                <p className="extra-guest-payment-title">Pembayaran biaya pemindahan</p>
                <p className="extra-guest-note">Biaya wajib dibayar sebelum kamar dipindahkan. Dukung satu atau dua metode.</p>
                <label className="extra-guest-field-label">Metode utama
                  <select className="extra-guest-input mt-1 h-10 px-3 normal-case" value={transferPaymentMethod}
                    onChange={e=>{setTransferPaymentMethod(e.target.value as MetodePembayaran);setTransferSecondMethod('');setTransferSplitAmount('');resetTransferRequest();}}>
                    {(['Cash','QRIS','Transfer'] as const).map(m=><option key={m} value={m}>{m}</option>)}
                  </select>
                </label>
                <label className="extra-guest-field-label">Metode kedua (opsional)
                  <select className="extra-guest-input mt-1 h-10 px-3 normal-case" value={transferSecondMethod}
                    onChange={e=>{setTransferSecondMethod(e.target.value as MetodePembayaran | '');setTransferSplitAmount('');resetTransferRequest();}}>
                    <option value="">Satu metode saja</option>
                    {(['Cash','QRIS','Transfer'] as const).filter(m=>m!==transferPaymentMethod).map(m=><option key={m} value={m}>{m}</option>)}
                  </select>
                </label>
                {transferSecondMethod && <label className="extra-guest-field-label">Nominal {transferPaymentMethod}
                  <RupiahInput value={transferSplitAmount} min="1" max={transferQuote.charge - 1}
                    onChange={value=>{setTransferSplitAmount(value);resetTransferRequest();}}
                    className="extra-guest-input mt-1 h-10 px-3 normal-case"/>
                  <span className="extra-guest-note block pt-1 normal-case">
                    Nominal {transferSecondMethod}: {rupiah(Math.max(0,transferQuote.charge-Number(transferSplitAmount||0)))}
                  </span>
                </label>}
                {(!paymentSessionId || paymentSessionLoading || paymentSessionError || needsAssistedContext) && (
                  <p role="alert" className="text-xs font-bold text-red-700">
                    {paymentSessionError || 'Sesi kas operator harus aktif sebelum menerima pembayaran.'}
                  </p>
                )}
              </div>
            )}
            <label className="extra-guest-field-label">Alasan pemindahan (10–500 karakter)
              <textarea rows={3} maxLength={500} value={transferReason} disabled={transferBusy}
                className="extra-guest-input mt-1 p-3 normal-case"
                onChange={e=>{setTransferReason(e.target.value);setTransferError('');resetTransferRequest();}}/>
            </label>
            <label className="extra-guest-field-label">Ketik ulang ID Transaksi untuk konfirmasi
              <input value={transferConfirmation} autoComplete="off" spellCheck={false}
                placeholder={transferBooking.transaction_number} disabled={transferBusy}
                className="extra-guest-input transfer-room-confirm-id mt-1 h-11 px-3 normal-case"
                onChange={e=>{setTransferConfirmation(e.target.value);setTransferError('');}}/>
            </label>
            {transferError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{transferError}</p>}
            <div className="extra-guest-footer">
              <Button type="button" variant="outline" className="extra-guest-cancel" disabled={transferBusy} onClick={closeRoomTransfer}>Batal</Button>
              <Button type="button" className="extra-guest-primary" onClick={()=>void confirmRoomTransfer()} disabled={
                transferBusy || rooms.loading || transactions.loading || packagePrices.loading
                || Boolean(rooms.error) || Boolean(transactions.error) || Boolean(packagePrices.error)
                || !transferQuote || !transferOptions.some(r=>r.id===transferTargetRoomId)
                || transferReason.trim().length<10 || transferReason.trim().length>500
                || transferConfirmation!==transferBooking.transaction_number
                || (transferQuote.charge>0 && (!paymentSessionId || paymentSessionLoading || Boolean(paymentSessionError) || needsAssistedContext))
                || (transferQuote.charge>0 && Boolean(transferSecondMethod) && (transferSecondMethod===transferPaymentMethod
                  || Number(transferSplitAmount)<=0 || Number(transferSplitAmount)>=transferQuote.charge))
              }>
                {transferBusy?'Memproses…':'Konfirmasi Pindah Kamar'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {transferSuccess && (
        <PindahKamarBerhasil transfer={transferSuccess} onClose={() => setTransferSuccess(null)} />
      )}

      {historicalBookingId && canManageBooking && (
        <OwnerBookingHistoricalCorrection transactionId={historicalBookingId}
          onClose={() => setHistoricalBookingId('')}
          onCompleted={() => {
            setHistoricalBookingId('');
            setAdminResult('Rekonsiliasi historis berhasil: status transaksi SELESAI; pembayaran lama tetap utuh.');
            void Promise.allSettled([transactions.refresh(), rooms.refresh(), payments.refresh()]);
          }} />
      )}
      {adminBooking && canManageBooking && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-navy-deep/80 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label="Kelola Booking khusus Owner" className="w-full max-w-lg space-y-4 rounded-2xl border border-gold/25 bg-[#F7F6F3] p-5 text-[oklch(0.22_0.02_75)] shadow-2xl">
            <div>
              <h2 className="text-lg font-bold">Kelola Booking</h2>
              <p className="text-sm text-muted-foreground">Khusus Owner · {adminBooking.transaction_number}</p>
            </div>
            <fieldset className="grid grid-cols-2 gap-2" disabled={adminBusy}>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <input type="radio" name="booking-owner-action" checked={adminAction === 'cancel'} onChange={() => {setAdminAction('cancel');setAdminError('');}} />
                Batalkan Booking
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <input type="radio" name="booking-owner-action" checked={adminAction === 'reschedule'} onChange={() => {setAdminAction('reschedule');setAdminError('');}} />
                Ubah Jadwal
              </label>
            </fieldset>
            {adminAction === 'cancel' ? (
              <div className="rounded-lg border border-amber-500/30 bg-white p-3 text-sm">
                <strong>Pembatalan administratif saja.</strong> Pembayaran Booking tidak dikembalikan, dan struk, komisi serta catatan kas tetap tersimpan.
                {adminBookingIsFuture && (
                  <label className="mt-3 flex cursor-pointer items-start gap-2">
                    <input type="checkbox" checked={adminFutureAcknowledged} disabled={adminBusy} onChange={(e) => setAdminFutureAcknowledged(e.target.checked)} className="mt-1" />
                    Saya sebagai Owner menyetujui pembatalan Booking masa depan ini.
                  </label>
                )}
              </div>
            ) : (
              <label className="block text-sm">
                Jadwal Check-in baru (WIB)
                <input type="datetime-local" value={adminNewCheckIn} disabled={adminBusy} onChange={(e) => setAdminNewCheckIn(e.target.value)}
                  className="mt-1 block h-11 w-full rounded-lg border border-foreground/20 bg-white px-3" />
                <span className="mt-1 block text-xs text-muted-foreground">Konfirmasi paling lambat 2 jam sebelum jadwal lama. Jadwal baru dihitung otomatis menurut paket; perubahan harga Weekday/Weekend akan ditolak.</span>
                {adminRescheduleWindowClosed && (
                  <span role="alert" className="mt-2 block text-xs font-semibold text-red-700">
                    Batas perubahan jadwal Booking ini sudah lewat. Jadwal tidak dapat diubah.
                  </span>
                )}
              </label>
            )}
            <label className="block text-sm">
              Alasan Owner (10–500 karakter)
              <textarea value={adminReason} disabled={adminBusy} maxLength={500} rows={3} onChange={(e) => setAdminReason(e.target.value)}
                placeholder="Alasan administratif yang jelas" className="mt-1 w-full resize-y rounded-lg border border-foreground/20 bg-white p-3" />
            </label>
            <label className="block text-sm">
              Ketik ulang nomor transaksi sebagai konfirmasi
              <input type="text" autoComplete="off" spellCheck={false} value={adminConfirmation} disabled={adminBusy}
                onChange={(e) => setAdminConfirmation(e.target.value)} placeholder={adminBooking.transaction_number}
                className="mt-1 h-11 w-full rounded-lg border border-foreground/20 bg-white px-3 font-mono" />
            </label>
            {adminError && <p role="alert" className="text-sm font-medium text-red-700">{adminError}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={adminBusy} onClick={closeAdminBooking}>Tutup tanpa perubahan</Button>
              <Button type="button" disabled={adminBusy || adminConfirmation !== adminBooking.transaction_number || adminReason.trim().length < 10 || (adminAction === 'cancel' && adminBookingIsFuture && !adminFutureAcknowledged) || (adminAction === 'reschedule' && adminRescheduleWindowClosed)}
                onClick={() => void applyAdminBooking()}>
                {adminBusy ? 'Memproses…' : adminAction === 'cancel' ? 'Batalkan Booking' : 'Simpan Jadwal'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {open && !readOnly && (
        <FormulirPemesanan
          mode="booking"
          onClose={() => setOpen(false)}
          onSaved={async () => { await Promise.all([transactions.refresh(), guests.refresh()]); }}
        />
      )}

      {selectedBooking && selectedBooking.status === 'booking' && !readOnly && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-navy-deep/75 backdrop-blur-sm p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pelunasan dan Check-in"
            className="w-full max-w-md rounded-2xl bg-background p-5 shadow-lembut"
          >
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
  <h2 className="text-lg font-bold">Pelunasan & Check-in Booking</h2>
  <p className="text-sm text-muted-foreground">
    {selectedBooking.transaction_number}
  </p>
</div>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Tutup"
                disabled={busy}
                onClick={closeCheckIn}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <dl className="divide-y divide-border rounded-2xl border border-border bg-card text-sm">
              <div className="flex justify-between px-4 py-3">
                <dt className="text-muted-foreground">Total tagihan</dt>
                <dd className="font-semibold">
                  {rupiah(selectedTotal)}
                </dd>
              </div>

              <div className="flex justify-between px-4 py-3">
                <dt className="text-muted-foreground">DP diterima</dt>
                <dd className="font-semibold">{rupiah(selectedSummary.dp)}</dd>
              </div>
              <div className="flex justify-between px-4 py-3">
                <dt className="text-muted-foreground">Pelunasan lainnya</dt>
                <dd className="font-semibold">{rupiah(selectedSummary.pelunasan)}</dd>
              </div>
              <div className="flex justify-between px-4 py-3">
                <dt className="text-muted-foreground">Total dibayar</dt>
                <dd className="font-semibold">{rupiah(selectedPaid)}</dd>
              </div>
              <div className="flex justify-between bg-primary-soft px-4 py-3 font-bold">
                <dt>Sisa wajib dilunasi</dt>
                <dd className="font-bold text-primary">{rupiah(selectedRemaining)}</dd>
              </div>
            </dl>

            {canTransferBooking && (
              <Button type="button" variant="outline" className="mt-3 w-full" disabled={busy}
                onClick={() => { closeCheckIn(); openRoomTransfer(selectedBooking.id); }}>
                <ArrowLeftRight className="mr-2 size-4" /> Pindah Kamar Sebelum Check-in
              </Button>
            )}
            {packages.rows.find(item => item.id === selectedBooking.package_id)?.time_mode === 'duration' && (
              <p className="mt-2 text-xs text-muted-foreground">
                Batas Check-out dihitung dari waktu Check-in aktual menurut durasi paket. Jadwal Booking tetap tersimpan.
              </p>
            )}

            <p className="mt-5 rounded-xl bg-secondary px-3 py-2 text-sm">
              {activePaymentSession
                ? 'Sesi kas aktif terhubung otomatis ke pembayaran.'
                : needsAssistedContext
                  ? 'Sesi bantuan belum ditentukan. Buka halaman Keuangan untuk memilih konteks sesi aktif.'
                  : 'Belum ada sesi kas aktif. Buka sesi sebelum mencatat pembayaran.'}
            </p>

            {selectedArrival?.kind === 'action' || selectedArrival?.kind === 'verify' ? (
              <p role="alert" className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm font-semibold text-red-600">
                PERLU TINDAKAN · Jadwal Booking telah berakhir atau tidak lengkap.
                Pelunasan dan Check-in tidak boleh dilanjutkan tanpa penanganan resmi Owner.
              </p>
            ) : selectedRemaining > 0 ? (
              <div className="mt-5 space-y-4">
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
                  DP diterima {rupiah(selectedSummary.dp)}. <strong>Sisa wajib dilunasi {rupiah(selectedRemaining)}</strong> sebelum Check-in.
                </p>
                {paymentMethods.map((method) => (
                  <label key={method} className="block text-sm">
                    Nominal {method}
                    <RupiahInput
                      min="1"
                      max={selectedRemaining}
                      value={paymentAmounts[method] ?? ''}
                      onChange={(value) =>
                        setPaymentAmounts((current) => ({ ...current, [method]: value }))
                      }
                      className="mt-1 h-12 w-full rounded-xl border border-input bg-background px-4"
                    />
                  </label>
                ))}

                <div>
                  <p className="mb-2 text-sm">Metode pembayaran (maks. {featureFlags.combinedPayment ? '2' : '1'})</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(['Cash', 'QRIS', 'Transfer'] as const).map((method) => (
                      <Button
                        key={method}
                        type="button"
                        variant={paymentMethods.includes(method) ? 'default' : 'outline'}
                        disabled={!paymentMethods.includes(method) && paymentMethods.length >= 2}
                        onClick={() => {
                          const next = choosePaymentMethods(paymentMethods, method, featureFlags.combinedPayment);
                          const newlySelected = !paymentMethods.includes(method);
                          setPaymentAmounts(current => {
                            if (!featureFlags.combinedPayment) return amountAfterPaymentSwitch(current, paymentMethods, method, false);
                            const amounts = { ...current };
                            if (newlySelected) amounts[method] = amounts[method] ?? '';
                            else if (!next.includes(method)) delete amounts[method];
                            return amounts;
                          });
                          setPaymentMethods(next);
                          if (newlySelected) setPaymentIdempotencyKeys(current => ({ ...current, [method]: current[method] ?? crypto.randomUUID() }));
                          setMessage('');
                        }}
                      >
                        {method}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
  <div className="mt-5 rounded-2xl border border-border bg-primary-soft px-5 py-6 text-center">
    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary text-2xl font-bold text-primary-foreground">
      ✓
    </div>

    <h3 className="mt-4 text-lg font-bold">
      Pembayaran sudah lunas!
    </h3>

    <p className="mt-1 text-sm text-muted-foreground">
      Total pembayaran sudah tercatat lunas.
    </p>

    <p className="mt-3 text-sm font-semibold">
      Booking siap untuk proses Check-in.
    </p>
  </div>
)}

            {message && (
  <p
    role="alert"
    className="mt-4 text-sm text-destructive"
  >
    {message}
  </p>
)}

            <div className="mt-6">
  {selectedArrival?.kind === 'action' || selectedArrival?.kind === 'verify' ? (
    <Button type="button" variant="outline" className="h-12 w-full" disabled={busy} onClick={closeCheckIn}>
      Kembali ke Daftar Booking
    </Button>
  ) : selectedRemaining > 0 ? (
    <div className="flex gap-3">
      <Button
        type="button"
        variant="outline"
        className="h-12 flex-1 rounded-xl"
        disabled={busy}
        onClick={closeCheckIn}
      >
        Batal
      </Button>

      <Button
        type="button"
        className="h-12 flex-[2] rounded-xl"
        disabled={busy}
        onClick={() => void recordPayment()}
      >
        {busy ? 'Memproses…' : 'Catat Pembayaran Sisa'}
      </Button>
    </div>
  ) : (
    <div className="flex flex-col items-center gap-3">
      <Button
        type="button"
        className="h-14 w-full max-w-xs rounded-xl text-base font-bold"
        disabled={busy}
        onClick={() => void finishCheckIn()}
      >
        {busy ? 'Memproses…' : 'Check-in'}
      </Button>

      <Button
        type="button"
        variant="ghost"
        className="h-10 px-8"
        disabled={busy}
        onClick={closeCheckIn}
      >
        Batal
      </Button>
    </div>
  )}
</div>
          </div>
        </div>
      )}
      </Kerangka>
  </>
);
}

function JudulJumlah({ label, jumlah }: { label: string; jumlah: number }) {
  return (
    <div className="bk-section-header">
      <h2>{label}</h2>
      <span className="bk-section-count">{jumlah}</span>
      <span className="bk-section-divider" aria-hidden="true" />
    </div>
  );
}
