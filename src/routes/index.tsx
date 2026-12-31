import { isNewYearPricing, NEW_YEAR_SEASON } from '@/lib/year-end-pricing';
import { Donat } from "@/components/dashboard-income-composition";
import { MobileDashboardGreeting } from "@/components/adaptive-header";
import { PremiumSelect } from '@/components/premium-select';
import { usePremiumConfirmation } from '@/components/premium-confirmation';
import { rpc } from "@/lib/data-live";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Info,
  UtensilsCrossed,
  History,
  CreditCard,
  ArrowUpRight,
  SlidersHorizontal,
  X,
  CalendarPlus,
  CalendarDays,
  Clock3,
  CircleDollarSign,
  Brush,
  BedDouble,
  Eye,
  FileText,
  LogIn,
  LogOut,
  ReceiptText,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  Receipt,
  BarChart3,
  Activity,
  UserPlus,
  Users,
  Target,
  Flag,
  Search,
  type LucideIcon,
} from "lucide-react";
import { BellRing } from "lucide-react";
import { Kerangka, MenuProfil } from "@/components/kerangka";
import { RupiahInput } from '@/components/rupiah-input';
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { bacaTargetOmzet, KUNCI_TARGET_TAHAPAN, progresOmzetBonus, validasiTargetOmzet, zonaTargetOmzet, type TargetOmzetTahapan } from "@/lib/target-omzet";
import { readSharedTurnover, saveSharedTurnover } from "@/lib/dashboard-turnover-shared";
import panorama from "@/assets/panorama-kota-malam.png.asset.json";
import panoramaPagi from "@/assets/panorama-kota-pagi-cerah.webp.asset.json";
import { PintasanModeTampilan, useModeTampilan } from "@/components/mode-tampilan";
import { FormulirPemesanan } from "@/components/formulir-pemesanan";
import { OfferQueue } from "@/components/reservation-offer-queue";
import { canPreviewBookingQuote } from "@/lib/booking-quote";
import type { OfferDetail } from "@/lib/reservation-offers";
import { PopupBerhasil } from "@/components/check-in-berhasil";
import { KonfirmasiCheckout, CheckoutBerhasil, type CheckoutPresentation } from "@/components/checkout-premium-popup";
import { CheckoutTimeResolution, type StayTimeKind, type StayTimeActionResult } from "@/components/checkout-time-resolution";
import { StayTimeProofActions } from "@/components/stay-time-proof-actions";
import { checkoutTimeWindow } from "@/lib/checkout-time-policy";
import { skalaGrafik, skalaAdaptif, posisiSkala, labelJuta, type ModeGrafik } from "@/lib/skala-grafik";
import { DetailTransaksi } from "@/components/detail-transaksi";
import { ReceiptDashboardButton } from "@/components/receipt-actions";
import { TambahTamuAction } from "@/components/tambah-tamu-action";
import { BookingRevisionDialog } from "@/components/booking-revision-dialog";
import { StayActionsDialog } from "@/components/stay-actions-dialog";
import { usePeran } from "@/lib/peran";
import {canChangeFnbStock} from "@/lib/fnb-placeholder-access";
import {FnbOrders} from "@/components/fnb-orders";
import { useSmartRoomSchedule } from "@/lib/use-smart-room-schedule";
import { roomGapBeforeNextBooking } from "@/lib/smart-room-allocation";
import { rupiah } from "@/lib/data-contoh";
import { readPresentation } from "@/lib/read-lifecycle";
import { useTable, useTransaksiOperasional } from "@/lib/data-live";
import { meta } from "@/lib/meta";
import { whatsAppReservationRecipient, openWhatsApp } from "@/lib/whatsapp";
import { prepareSmartContact } from "@/lib/smart-whatsapp-contact";
import { supabase } from "@/integrations/supabase/client";
import { useSesiKasKonteks } from "@/lib/sesi-kas";
import { roomOvertimeIndicator } from "@/lib/room-overtime";
import { roomAvsPresentation } from "@/lib/room-avs-presentation";
import { bookingDalamPantauanStatusKamar, buatBarisPantauanStatusKamar, urutkanBarisStatusKamar } from "@/lib/dashboard-booking-window";
import { formatTimerKamar, tanggalRingkasKamarWib, labelCheckoutKamar, tanggalWaktuKamarWib } from "@/lib/room-status-time";
import { countNewStaysToday, stayActivityTotals, wibDayBounds, classifyGuestVisitsToday, dashboardRoomSlots, dailyTransactionProgress, transactionProgressColor, dashboardRoomTypeLabels, type GuestStay } from "@/lib/dashboard-stay-activity";
import { jenisPembayaranAktivitas } from "@/lib/dashboard-activity-type";
import { PopupPerluTindakan } from "@/components/popup-perlu-tindakan";
import { DashboardBookingCheckIn } from "@/components/dashboard-booking-checkin";
import { usePaymentConfirmation } from "@/lib/use-payment-confirmation";
import { DialogCheckInBerhasil } from "@/components/konfirmasi-pembayaran";
import { HeaderDetail, BagianDetail, NilaiDetail, kelasPopupDetail } from "@/components/detail-premium";
import "@/components/dashboard-panel.css";
import "@/components/dashboard-stay-kpis.css";

export const Route = createFileRoute("/")({
  head: () => {
    const metadata = meta("Ringkasan", "Ringkasan harian Baturaden 25 Homestay: pendapatan, kamar, booking, dan housekeeping.");
    return metadata;
  },
  component: Ringkasan,
});

const BATAS_HAMPIR_HABIS_MS = 15 * 60 * 1000;

function formatDurasi(milidetik: number) {
  const totalDetik = Math.floor(Math.max(0, milidetik) / 1000);
  const jam = Math.floor(totalDetik / 3600);
  const menit = Math.floor((totalDetik % 3600) / 60);
  const detik = totalDetik % 60;

  return [jam, menit, detik]
    .map((angka) => String(angka).padStart(2, "0"))
    .join(":");
}

function formatSisaWaktu(endsAt: string | null, sekarang: number) {
  if (!endsAt) {
    return {
      status: "unknown" as const,
      waktu: "—",
      label: "WAKTU BELUM TERSEDIA",
      kelas: "text-muted-foreground",
    };
  }

  const selisih = new Date(endsAt).getTime() - sekarang;

  if (!Number.isFinite(selisih)) {
    return {
      status: "unknown" as const,
      waktu: "—",
      label: "WAKTU BELUM TERSEDIA",
      kelas: "text-muted-foreground",
    };
  }

  if (selisih > BATAS_HAMPIR_HABIS_MS) {
    return {
      status: "normal" as const,
      waktu: formatDurasi(selisih),
      label: "TERISI",
      kelas: "text-siap-foreground",
    };
  }

  if (selisih >= 0) {
    return {
      status: "hampir" as const,
      waktu: formatDurasi(selisih),
      label: "TERISI",
      kelas: "text-v0-warning",
    };
  }

  return {
    status: "expired" as const,
    waktu: formatDurasi(0),
    label: "TERISI",
    kelas: "text-bahaya-foreground",
  };
}

function formatStatusBooking(scheduledCheckIn = "", scheduledCheckOut = "", sekarang = 0) {
  const mulai = new Date(scheduledCheckIn).getTime();
  const akhir = new Date(scheduledCheckOut).getTime();
  if (!Number.isFinite(mulai) || !Number.isFinite(akhir) || akhir <= mulai) {
    return { status: "unknown" as const, waktu: "—", label: "PERLU VERIFIKASI", kelas: "text-bahaya-foreground" };
  }
  if (sekarang >= akhir) {
    return { status: "expired" as const, waktu: "00:00:00", label: "PERLU TINDAKAN", kelas: "text-bahaya-foreground" };
  }
  if (sekarang > mulai) {
    return { status: "late" as const, waktu: formatDurasi(akhir - sekarang), label: "TERLAMBAT", kelas: "text-v0-warning" };
  }
  return { status: "booking" as const, waktu: formatDurasi(mulai - sekarang), label: "BOOKING", kelas: "text-gold-light" };
}

function namaDepan(nama: string | undefined) {
  const bersih = (nama ?? "").trim().replace(/\s+/g, " ");
  const kata = bersih.split(" ")[0];
  if (!kata) return "Tamu";
  return kata
    .split("-")
    .map((bagian) => (bagian ? bagian.charAt(0).toUpperCase() + bagian.slice(1).toLowerCase() : bagian))
    .join("-");
}

function kodePaket(name: string | undefined) {
  const kode: Record<string, string> = {
    "Paket 2 Jam": "P2",
    "Paket 4 Jam": "P4",
    "Paket 6 Jam": "P6",
    "Paket 12 Jam": "P12",
    "Paket 24 Jam": "P24",
    "Paket Pagi": "PP",
    "Paket Malam": "PM",
    "Paket Harian": "PH",
    "Paket Mingguan": "PW",
  };

  return name ? (kode[name] ?? name) : "—";
}

function tanggalWib(value: string | number) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

function jamWib(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

const statusKamarMap = { ready: "siap", occupied: "terisi", dirty: "perlu", cleaning: "sedang" } as const;

function Ringkasan() {
  const bookingCheckInConfirmation = usePaymentConfirmation();
  const roomTableScroll = useRef<HTMLDivElement>(null);
  const activityTableScroll = useRef<HTMLDivElement>(null);
  function geserTabel(panel: 'kamar' | 'aktivitas', arah: -1 | 1) {
    const element = (panel === 'kamar' ? roomTableScroll : activityTableScroll).current;
    if (!element) return;
    // The scroll owner is the outer frame, not the nested body. Explicit
    // mobile content widths guarantee scrollWidth > clientWidth.
    const distance = Math.max(180, Math.round(element.clientWidth * 0.78));
    element.scrollBy({ left: arah * distance, behavior: 'smooth' });
  }
  const { peran, nama, posisi, posisiKode, masuk, training } = usePeran();

  const isReceptionistActivity = posisiKode === "receptionist";
  const isFinanceViewer = peran === "owner" || posisiKode === "supervisor";
  const canReadDashboardExpenses = isFinanceViewer || isReceptionistActivity;
  const canReadFullActivity = peran === "owner" || posisiKode === "supervisor" || isReceptionistActivity;
  const rooms = useTable("rooms");
  const transactions = useTransaksiOperasional();
  const payments = useTable("payments");
  const guests = useTable("guests");
  const roomTypes = useTable("room_types");
  const packages = useTable("packages");
  const activityLogs = useTable("activity_logs", peran === "owner");
  const employees = useTable("employees", peran === "owner");
  const bolehLihatHousekeeping = peran === "owner" || ["supervisor", "housekeeping", "inspector"].includes(posisiKode ?? "");
  const housekeepingHistory = useTable("housekeeping_history", bolehLihatHousekeeping);
  const housekeepingChecklists = useTable("housekeeping_checklists", bolehLihatHousekeeping);
  // Existing LIVE RLS restricts Receptionist to their own recorded expenses.
  // Do not expand permissions or present that subset as property-wide expenses.
  const financeExpenses = useTable("finance_expenses", canReadDashboardExpenses, undefined, false, true);
  const {
    sessionId: checkoutSessionId,
    activeSession: checkoutActiveSession,
    isTraining: isCheckoutTraining,
    loading: checkoutSessionLoading,
    error: checkoutSessionError,
  } = useSesiKasKonteks();

  const smartSchedule = useSmartRoomSchedule(masuk && !training.is_training && !isCheckoutTraining &&
    !checkoutSessionLoading && ["owner","receptionist","supervisor"].includes(posisiKode ?? ""), posisiKode ?? "");
  const kamar = rooms.rows;
  const transaksi = transactions.rows;

  const [sekarang, setSekarang] = useState(() => Date.now());
  const [roomSlotType, setRoomSlotType] = useState<string | null>(null);
  const [guestVisitKind, setGuestVisitKind] = useState<"new" | "returning" | null>(null);
  // Every extend is one persisted finance_charge_events row, even if the same
  // room was extended repeatedly. RLS only exposes full totals to Owner/Supervisor.
  const hariAktivitas = wibDayBounds(sekarang);
  const dashboardKpiEnabled = masuk && canReadFullActivity && !training.is_training;
  const seasonToday = useQuery({
    queryKey: ['dashboard-season', hariAktivitas.key, posisiKode],
    enabled: dashboardKpiEnabled,
    queryFn: async () => {
      const { data, error } = await rpc('get_operational_day_mode', { _calendar_date: hariAktivitas.key });
      if (error || (data !== 'weekday' && data !== 'weekend')) throw new Error('Season belum terverifikasi');
      return data as 'weekday' | 'weekend';
    },
    refetchInterval: 20_000,
  });
  const dailyTransactionCounts = useQuery({
    queryKey: ['dashboard-transaction-counts', hariAktivitas.key, peran, posisiKode, nama],
    enabled: dashboardKpiEnabled,
    queryFn: async ({signal}) => {
      const [walkIn, booking] = await Promise.all([
        supabase.from('transactions').select('id', {count:'exact',head:true})
          .is('demo_archived_at',null).is('scheduled_check_in',null)
          .in('status',['check_in','check_out'])
          .gte('started_at',hariAktivitas.startIso).lt('started_at',hariAktivitas.endIso).abortSignal(signal),
        supabase.from('transactions').select('id', {count:'exact',head:true})
          .is('demo_archived_at',null).not('scheduled_check_in','is',null)
          .in('status',['booking','check_in','check_out'])
          .gte('created_at',hariAktivitas.startIso).lt('created_at',hariAktivitas.endIso).abortSignal(signal),
      ]);
      if (walkIn.error || booking.error || walkIn.count === null || booking.count === null)
        throw new Error('Jumlah transaksi belum terverifikasi');
      return {walkIn:walkIn.count, booking:booking.count};
    },
    refetchInterval:20_000,
  });
  const extendHariIni = useQuery({
    queryKey: ['dashboard-extend-count', hariAktivitas.key],
    enabled: canReadFullActivity && !isReceptionistActivity,
    queryFn: async () => {
      const { count, error } = await supabase.from('finance_charge_events')
        .select('id', { head: true, count: 'exact' })
        .eq('kind', 'extend')
        .gte('created_at', hariAktivitas.startIso)
        .lt('created_at', hariAktivitas.endIso);
      if (error) throw error;
      if (count === null) throw new Error('Hitungan Extend belum tersedia');
      return count;
    },
    refetchInterval: 20_000,
  });

  // Receptionist needs the full daily activity totals, not the underlying
  // commission or charge-event rows. This authenticated aggregate RPC uses
  // server-side WIB dates and counts ALL operators' Extend actions.
  const receptionistActivityToday = useQuery({
    queryKey: ['dashboard-receptionist-stay-activity', hariAktivitas.key],
    enabled: isReceptionistActivity,
    queryFn: async () => {
      const { data, error } = await rpc('read_dashboard_stay_activity_today', {});
      if (error) throw error;
      const row = data as {
        date_wib?: string; new_stays?: number;
        extend_events?: number; total?: number;
      } | null;
      if (!row || row.date_wib !== hariAktivitas.key
        || !Number.isSafeInteger(row.new_stays)
        || !Number.isSafeInteger(row.extend_events)
        || row.new_stays! < 0 || row.extend_events! < 0) {
        throw new Error('Hitungan aktivitas WIB belum tersedia');
      }
      const totals = stayActivityTotals(row.new_stays!, row.extend_events!);
      if (totals.total !== row.total) throw new Error('Total aktivitas tidak konsisten');
      return totals;
    },
    refetchInterval: 20_000,
  });

  // Same authenticated transaction RLS as the guest history page. Read only
  // the fields needed for demographics, not the financial or personal details.
  // Stable pages avoid classifying a returning guest as new at the API row cap.
  const guestVisitsToday = useQuery({
    queryKey: ['dashboard-guest-visits', hariAktivitas.key, peran, posisiKode, nama],
    enabled: masuk && canReadFullActivity && !training.is_training,
    queryFn: async ({ signal }) => {
      const rows: (GuestStay & {room_id:string; ends_at:string|null; checked_out_at:string|null})[] = [];
      let expectedCount: number | null = null;
      for (let offset = 0; ; offset += 500) {
        const { data, error, count } = await supabase.from('transactions')
          .select('id,guest_id,started_at,status,demo_archived_at,room_id,ends_at,checked_out_at', { count: 'exact' })
          .is('demo_archived_at', null)
          .in('status', ['check_in', 'check_out'])
          .lt('started_at', hariAktivitas.endIso)
          .order('id', { ascending: true })
          .range(offset, offset + 499)
          .abortSignal(signal);
        if (error) throw error;
        if (count === null || (expectedCount !== null && expectedCount !== count))
          throw new Error('Riwayat kunjungan berubah saat dibaca');
        expectedCount = count;
        rows.push(...(data ?? []));
        if ((data?.length ?? 0) < 500) break;
      }
      if (rows.length !== expectedCount || new Set(rows.map(row => row.id)).size !== rows.length)
        throw new Error('Riwayat kunjungan belum lengkap');
      const result = classifyGuestVisitsToday(rows, hariAktivitas);
      return {...result, newGuests:result.newVisits.length, returningGuests:result.returningVisits.length};
    },
    refetchInterval: 20_000,
  });

  // Read only the charge events referenced by visible payments. RLS may hide
  // other operators' events; in that case the label falls back to "Pembayaran".
  const chargeEventIds = useMemo(
    () => [...new Set(payments.rows.map((p) => p.charge_event_id).filter((id): id is string => Boolean(id)))].sort(),
    [payments.rows],
  );
  const chargeEventKinds = useQuery({
    queryKey: ["dashboard-activity-charge-kinds", chargeEventIds.join("|")],
    enabled: chargeEventIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("finance_charge_events")
        .select("id, kind")
        .in("id", chargeEventIds);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((row) => [row.id, row.kind]));
    },
  });

  const [detailTransactionId, setDetailTransactionId] = useState<string | null>(null);
  const [stayActionId, setStayActionId] = useState<string | null>(null);
  const stayActionItem = transaksi.find(t => t.id === stayActionId);
  const [bookingCheckInId, setBookingCheckInId] = useState<string | null>(null);
  const [detailExpenseId, setDetailExpenseId] = useState<string | null>(null);
  const [checkingOutId, setCheckingOutId] = useState<string | null>(null);
  const [checkoutPending, setCheckoutPending] = useState<CheckoutPresentation | null>(null);
  const [checkoutSuccess, setCheckoutSuccess] = useState<{ checkout: CheckoutPresentation; checkedOutAt: string } | null>(null);
  const [checkoutError, setCheckoutError] = useState("");
  const canOwnerCheckout = masuk && peran === 'owner' && posisiKode === 'owner' && !training.is_training && !isCheckoutTraining;
  const ownerCheckoutPin = useQuery({
    queryKey: ['owner-checkout-pin-status'],
    enabled: canOwnerCheckout,
    retry: false, staleTime: 0, refetchOnMount: 'always',
    queryFn: async () => {
      const { data, error } = await rpc('owner_checkout_pin_status', {});
      if (error || typeof data?.configured !== 'boolean') throw new Error('PIN Owner belum tersedia');
      return data.configured as boolean;
    },
  });
  const [checkoutTimeMode, setCheckoutTimeMode] = useState<StayTimeKind | null>(null);
  const [checkoutTimeResult, setCheckoutTimeResult] = useState<{
    checkout: CheckoutPresentation; result: StayTimeActionResult;
  } | null>(null);
  const [checkoutOvertimeApprovedId, setCheckoutOvertimeApprovedId] = useState<string | null>(null);
  const [dashboardMessage, setDashboardMessage] = useState("");
  const [overtimeNoticeTrigger, setOvertimeNoticeTrigger] = useState<HTMLButtonElement | null>(null);
  const [pencarian, setPencarian] = useState("");
  const [kataCari, setKataCari] = useState("");

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSekarang(Date.now());
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  const kamarAktif = kamar.filter((item) => item.active);

  const hitung = (status: string) =>
    kamarAktif.filter(
      (item) =>
        item.status ===
        (
          {
            siap: "ready",
            terisi: "occupied",
            perlu: "dirty",
          } as Record<string, string>
        )[status],
    ).length;

  const pembayaranHariIni = payments.rows.filter(
    (payment) =>
      new Date(payment.created_at).toDateString() ===
      new Date(sekarang).toDateString(),
  );

  const bookingAktif = transaksi.filter(
    (item) => item.status === "booking",
  );

  // Pantau Booking sejak 24 jam sebelum CI, lalu TERUS tampilkan lintas hari
  // sampai Check-in/pembatalan resmi. Jadwal CO berlalu bukan pembatalan.
  const bookingDipantau = useMemo(() => bookingAktif.filter((item) =>
    bookingDalamPantauanStatusKamar(item.scheduled_check_in, item.scheduled_check_out, sekarang)
  ), [bookingAktif, sekarang]);

  const kamarTerisi = useMemo(() => {
    return transaksi
      .filter((item) => item.status === "check_in")
      .map((item) => {
        const room = kamar.find(
          (roomItem) => roomItem.id === item.room_id,
        );

        const guest = guests.rows.find(
          (guestItem) => guestItem.id === item.guest_id,
        );

        const roomType = roomTypes.rows.find(
          (typeItem) => typeItem.id === room?.room_type_id,
        );

        return {
          transaksi: item,
          room,
          guest,
          roomType,
          endsAtMs: item.ends_at
            ? new Date(item.ends_at).getTime()
            : Number.POSITIVE_INFINITY,
        };
      })
      .filter(
        (item) =>
          item.room?.active &&
          item.room.status === "occupied",
      )
      .sort((a, b) => a.endsAtMs - b.endsAtMs);
  }, [transaksi, kamar, guests.rows, roomTypes.rows]);

  const activityItems = useMemo(
    () => [...activityLogs.rows]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 5)
      .map((activity) => ({
        ...activity,
        actor: employees.rows.find((employee) => employee.user_id === activity.user_id)?.name ?? "Operator",
        title: activity.description || activity.action.replaceAll("_", " "),
      })),
    [activityLogs.rows, employees.rows],
  );

  const checkoutRoleAllowed =
    posisiKode === "owner" ||
    posisiKode === "receptionist" ||
    posisiKode === "supervisor" ||
    isCheckoutTraining;

  const smartContactAllowed = useRef(false);
  smartContactAllowed.current = masuk && !training.is_training && ['NONE','PASSED'].includes(training.status) && !isCheckoutTraining &&
    ['owner','receptionist','supervisor'].includes(posisiKode ?? '');
  const contactRequest = useRef(0);
  useEffect(() => () => { contactRequest.current++; }, []);
  async function contactRoom(item: {id:string;transaction_number:string;guest_id:string;room_id:string}, intent: 'room' | 'checkout') {
    const generation = ++contactRequest.current;
    const allowed = () => smartContactAllowed.current && contactRequest.current === generation;
    if (!allowed()) return;
    try {
      const target = await prepareSmartContact({id:item.id,number:item.transaction_number,guestId:item.guest_id,roomId:item.room_id},intent,allowed);
      if (!allowed()) return;
      if (target.warning) {
        setDashboardMessage(intent === 'checkout' ? 'Check-out berhasil. Pesan terima kasih belum tersedia; ' + target.warning.replace('Chat dibuka tanpa template.', 'WhatsApp tidak dibuka otomatis.') : target.warning);
        if (intent === 'checkout') return;
      }
      openWhatsApp(target.phone,target.message);
    } catch (e) {
      if (allowed()) setDashboardMessage((intent === 'checkout' ? 'Check-out berhasil. ' : '') +
        (e instanceof Error ? e.message : 'WhatsApp belum dapat dibuka.'));
    }
  }

  function totalPaid(transactionId: string) {
    return payments.rows
      .filter((payment) => payment.transaction_id === transactionId)
      .reduce((total, payment) => total + Number(payment.amount), 0);
  }

  function checkoutDisabledReason(
    item: (typeof transaksi)[number],
    room: (typeof kamar)[number] | undefined,
  ) {
    if (!checkoutRoleAllowed) return "Role ini tidak memiliki akses Check-out.";
    if (isCheckoutTraining && checkoutSessionLoading) return "Sesi Training sedang dimuat.";
    if (isCheckoutTraining && checkoutSessionError) return checkoutSessionError;
    if (isCheckoutTraining && !checkoutSessionId) return "Sesi kas Training yang sah belum tersedia.";
    if (payments.loading) return "Pembayaran sedang diverifikasi.";
    if (payments.error) return "Pembayaran belum dapat diverifikasi.";
    if (item.status !== "check_in") return "Transaksi sudah tidak aktif.";
    if (!room || room.status !== "occupied") return "Status kamar sudah berubah.";

    const total = Number(item.price_snapshot ?? NaN);
    if (!Number.isFinite(total) || total < 0 || totalPaid(item.id) < total) {
      return "Pembayaran transaksi belum sesuai ketentuan.";
    }

    return "";
  }

  async function checkOut(itemId: string, confirmed = false, ownerOverride?: { pin: string; reason: string }) {
    const item = transaksi.find((transaction) => transaction.id === itemId);
    const room = kamar.find((roomItem) => roomItem.id === item?.room_id);
    const guest = guests.rows.find((guestItem) => guestItem.id === item?.guest_id);

    if (checkingOutId) return;
    if (!item || !room || item.status !== "check_in" || room.status !== "occupied") {
      const reason = "Check-out gagal: transaksi atau status kamar sudah berubah.";
      setDashboardMessage(reason);
      if (confirmed) setCheckoutError(reason);
      await Promise.all([transactions.refresh(), rooms.refresh()]);
      return;
    }

    const disabledReason = checkoutDisabledReason(item, room);
    if (disabledReason) {
      const reason = `Check-out belum dapat dilakukan: ${disabledReason}`;
      setDashboardMessage(reason);
      if (confirmed) setCheckoutError(reason);
      return;
    }

    const checkout: CheckoutPresentation = {
      id: item.id,
      number: item.transaction_number,
      guestName: guest?.full_name ?? "Tamu tidak tersedia",
      roomNumber: room.room_number,
      startedAt: item.started_at,
      amount: Number(item.price_snapshot ?? 0),
      endsAt: item.ends_at,
    };
    if (!confirmed) {
      setCheckoutError("");
      setCheckoutPending(checkout);
      return;
    }
    if (checkoutPending?.id !== item.id) return;
    if (ownerOverride && (!canOwnerCheckout || !ownerCheckoutPin.isSuccess || !ownerCheckoutPin.data)) return;
    // Recheck with the live clock before calling RPC. This is UI defense only:
    // the database checkout guard is the authoritative rule.
    if (checkoutTimeWindow(item.ends_at, Date.now()).overdue &&
        checkoutOvertimeApprovedId !== item.id && !ownerOverride) {
      setCheckoutError('Toleransi 15 menit telah berakhir. Pilih Overtime atau Extend terlebih dahulu.');
      return;
    }

    setCheckingOutId(item.id);
    setDashboardMessage("");
    setCheckoutError("");

    try {
      const { data, error } = ownerOverride
        ? await rpc('owner_checkout_without_overtime', { _transaction_id: item.id, _pin: ownerOverride.pin, _reason: ownerOverride.reason })
        : await rpc(
            isCheckoutTraining
              ? "check_out_training_transaction"
              : "check_out_transaction",
            isCheckoutTraining
              ? { _transaction_id: item.id, _session_id: checkoutSessionId }
              : { _transaction_id: item.id },
          );

      if (error) {
        const reason = `Check-out gagal: ${error.message}`;
        setDashboardMessage(reason);
        setCheckoutError(reason);
        return;
      }

      if (ownerOverride && (data?.ok !== true || typeof data?.checked_out_at !== 'string')) {
        const messages: Record<string, string> = {
          PIN_NOT_SET: 'Buat PIN di Pengaturan → Keamanan.',
          PIN_INVALID: 'PIN Owner salah.',
          PIN_LOCKED: 'PIN terkunci 15 menit setelah lima percobaan gagal.',
          REASON_REQUIRED: 'Isi alasan keputusan Owner.',
        };
        setCheckoutError(messages[data?.code] ?? 'Check-out Owner belum dapat dipastikan. Periksa status transaksi.');
        return;
      }
      // The backend has confirmed success. Never leave the dialog actionable if
      // refreshing view state fails; retrying could duplicate operational actions.
      setCheckoutPending(null);
      setCheckoutOvertimeApprovedId(null);
      setCheckoutTimeMode(null);
      setCheckoutSuccess({ checkout, checkedOutAt: ownerOverride ? data.checked_out_at : new Date().toISOString() });
      setDashboardMessage(`Check-out ${item.transaction_number} berhasil. Kamar masuk alur Housekeeping.`);
      try {
        await Promise.all([transactions.refresh(), rooms.refresh(), payments.refresh()]);
      } catch {
        // The successful checkout must remain visible; the next dashboard sync
        // refreshes room and transaction data without re-running the RPC.
      }
      // Contact only after a confirmed non-training checkout; never retry the RPC.
      if (!isCheckoutTraining && !training.is_training) void contactRoom(item, "checkout");
    } catch (error) {
      const reason = `Check-out belum dapat dipastikan: ${error instanceof Error ? error.message : "Periksa status transaksi sebelum mencoba lagi."}`;
      setCheckoutError(reason);
      setDashboardMessage(reason);
    } finally {
      setCheckingOutId(null);
    }
  }

  const jumlahTerisi = hitung("terisi");
  const jumlahPerlu = hitung("perlu");
  const persenTerisi = kamarAktif.length > 0 ? Math.round((jumlahTerisi / kamarAktif.length) * 100) : 0;

  const pengeluaranRows = (canReadDashboardExpenses && !financeExpenses.error ? financeExpenses.rows : []) as unknown as {
    id: string; category: string; note: string; recorded_by: string; expense_number: string | null; amount: number; method: string; created_at: string;
  }[];
  const hariIni = tanggalWib(sekarang);
  const pemasukanHariIni = payments.rows.filter((p) => tanggalWib(p.created_at) === hariIni);
  const pengeluaranHariIni = pengeluaranRows.filter((e) => tanggalWib(e.created_at) === hariIni);
  const totalPengeluaranHariIni = canReadDashboardExpenses && !financeExpenses.loading && !financeExpenses.error
    ? pengeluaranHariIni.reduce((t, e) => t + Number(e.amount), 0) : null;
  const totalMetode = (m: string) =>
    pemasukanHariIni.filter((p) => p.method.toLowerCase() === m).reduce((t, p) => t + Number(p.amount), 0);
  const komposisi = [
    { label: "QRIS", warna: "var(--v0-info)", nominal: totalMetode("qris") },
    { label: "Transfer Bank", warna: "var(--warna-transfer, var(--gold))", nominal: totalMetode("transfer") },
    { label: "Cash", warna: "var(--v0-success)", nominal: totalMetode("cash") },
  ];

  const bookingPeringatan = useMemo(() => bookingDipantau
    .map((item) => ({ item, status: item.scheduled_check_in && item.scheduled_check_out ? formatStatusBooking(item.scheduled_check_in, item.scheduled_check_out, sekarang) : null }))
    .filter(({ item, status }) => status?.status === "late" || status?.status === "expired" || status?.status === "booking" && new Date(item.scheduled_check_in ?? 0).getTime() - sekarang <= BATAS_HAMPIR_HABIS_MS)
    .sort((a, b) => new Date(a.item.scheduled_check_in ?? 0).getTime() - new Date(b.item.scheduled_check_in ?? 0).getTime())
    .slice(0, 3), [bookingDipantau, sekarang]);

  // Overtime >120 menit tetap occupied DAN muncul di tabel utama; ringkasan tetap memberi peringatan.
  const overtimePerluTindakan = useMemo(
    () => kamarTerisi.filter(({ transaksi }) => roomOvertimeIndicator(transaksi, sekarang).needsAction),
    [kamarTerisi, sekarang],
  );

  // Stay aktif dan Booking mendatang mempunyai baris masing-masing.
  // Kamar yang masih occupied tidak menyembunyikan Booking check-in berikutnya.
  const statusKamarBaris = useMemo(
    () => urutkanBarisStatusKamar(buatBarisPantauanStatusKamar(kamarAktif, kamarTerisi, bookingDipantau, roomTypes.rows), sekarang),
    [bookingDipantau, kamarAktif, kamarTerisi, roomTypes.rows, sekarang],
  );

  // Indikator: hanya memakai status/timestamp dan aturan yang sudah ada di halaman ini.
  const indikator = useMemo(() => {
    const checklistTerbaru = new Map<string, { result: string | null; created_at: string }>();
    for (const checklist of housekeepingChecklists.rows) {
      if (!checklist.room_id) continue;
      const lama = checklistTerbaru.get(checklist.room_id);
      if (!lama || new Date(checklist.created_at).getTime() > new Date(lama.created_at).getTime()) {
        checklistTerbaru.set(checklist.room_id, { result: checklist.result, created_at: checklist.created_at });
      }
    }
    return {
      // Occupied overtime rooms remain occupied even when displayed in the action queue.
      terisi: kamarTerisi.length,
      booking: bookingDipantau.length,
      persiapan: kamarAktif.filter((room) => room.status === "dirty" || room.status === "cleaning").length,
      toleransi: kamarTerisi.filter(({ transaksi }) => roomAvsPresentation(true, transaksi.ends_at, sekarang) === "grace").length,
      terlambat: bookingDipantau.filter((item) => {
        const status = formatStatusBooking(item.scheduled_check_in ?? "", item.scheduled_check_out ?? "", sekarang).status;
        return status === "late" || status === "expired";
      }).length,
      perluTindakan: housekeepingChecklists.error ? null : kamarAktif.filter((room) => checklistTerbaru.get(room.id)?.result === "needs_action").length,
      overtime: overtimePerluTindakan.length,
    };
  }, [bookingDipantau, housekeepingChecklists.error, housekeepingChecklists.rows, kamarAktif, kamarTerisi, sekarang, overtimePerluTindakan]);

  const adaKondisiKamarLain = indikator.persiapan > 0 || (indikator.perluTindakan ?? 0) > 0;
  const indikatorStatus = [
    { label: "Terisi", warna: "var(--v0-success)", nilai: indikator.terisi, judul: "Kamar yang sedang terisi" },
    { label: "Booking", warna: "var(--v0-info)", nilai: indikator.booking, judul: "Booking sejak 24 jam sebelum jadwal Check-in yang belum Check-in" },
    { label: "Terlambat", warna: "var(--v0-ungu)", nilai: indikator.terlambat, judul: "Booking belum Check-in, termasuk yang sudah melewati jadwal Check-out" },
    { label: "Toleransi", warna: "var(--v0-warning)", nilai: indikator.toleransi, judul: "Kamar dalam masa toleransi 15 menit setelah batas Check-out" },
    { label: "Overtime", warna: "var(--v0-danger)", nilai: indikator.overtime, judul: "Kamar terisi yang lewat waktu Check-out" },
  ];


  const transaksiTerbaru = useMemo(() => {
    // Combined payments are persisted as two method rows by one atomic RPC.
    // Group only distinct methods with the exact same transaction, timestamp,
    // kind, session and charge event. Separate payments stay separate.
    const paymentBatches = new Map<string, typeof payments.rows>();
    for (const payment of payments.rows) {
      const key = [payment.transaction_id, payment.created_at, payment.kind, payment.cash_session_id ?? "", payment.charge_event_id ?? ""].join("|");
      const existing = paymentBatches.get(key);
      if (!existing) {
        paymentBatches.set(key, [payment]);
      } else if (existing.length < 2 && !existing.some((item) => item.method.toLowerCase() === payment.method.toLowerCase())) {
        existing.push(payment);
      } else {
        paymentBatches.set(key + "|" + payment.id, [payment]);
      }
    }

    const masuk = Array.from(paymentBatches.values()).flatMap((batch) => {
      const first = batch[0];
      if (!first) return [];
      const trx = transaksi.find((item) => item.id === first.transaction_id);
      if (!trx) return [];
      const guest = guests.rows.find((item) => item.id === trx.guest_id);
      const room = rooms.rows.find((item) => item.id === trx.room_id);
      const paket = packages.rows.find((item) => item.id === trx.package_id);
      const chargeKind = first.charge_event_id ? chargeEventKinds.data?.[first.charge_event_id] : undefined;
      const jenisTransaksi = jenisPembayaranAktivitas(first.kind, chargeKind, Boolean(trx.scheduled_check_in), Boolean(first.charge_event_id));
      const lokasi = [room?.room_number, paket?.name ? kodePaket(paket.name) : null].filter(Boolean).join(" | ");
      return [{
        id: "in-" + first.id,
        trxId: trx.id,
        expenseId: null,
        jenis: "masuk" as const,
        judul: namaDepan(guest?.full_name),
        detailAkhiran: "",
        lokasi,
        catatan: "",
        operator: "",
        sub: jenisTransaksi,
        nomor: trx.transaction_number,
        nominal: batch.reduce((sum, payment) => sum + Number(payment.amount), 0),
        metode: [...new Set(batch.map((payment) => payment.method))],
        waktu: first.created_at,
      }];
    });
    const keluar = canReadDashboardExpenses && !financeExpenses.error
      ? pengeluaranRows.map((expense) => {
          const operator = employees.rows.find((emp) => emp.user_id === expense.recorded_by)?.name ?? "";
          const catatan = expense.note ?? "";
          const bagianCatatan = catatan.trim().split(/\s+[—–-]\s+/)[0]?.trim() ?? "";
          return {
            id: "out-" + expense.id,
            trxId: null,
            expenseId: expense.id,
            jenis: "keluar" as const,
            judul: expense.category,
            detailAkhiran: bagianCatatan || operator,
            lokasi: "",
            catatan,
            operator,
            sub: "Pengeluaran",
            nomor: expense.expense_number ?? "—",
            nominal: Number(expense.amount),
            metode: [expense.method],
            waktu: expense.created_at,
          };
        })
      : [];
    return [...masuk, ...keluar]
      .sort((a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime())
      .slice(0, 20);
  }, [payments.rows, transaksi, guests.rows, rooms.rows, packages.rows, chargeEventKinds.data, pengeluaranRows, financeExpenses.error, canReadDashboardExpenses, employees.rows]);

  const [modeGrafik, setModeGrafik] = useState<ModeGrafik>("harian");
  const dataGrafik = useMemo(() => {
    const satuHari = 86_400_000;
    const bulanWib = (v: string | number) => tanggalWib(v).slice(0, 7);
    if (modeGrafik === "harian") {
      return Array.from({ length: 7 }, (_, i) => {
        const t = sekarang - (6 - i) * satuHari;
        const d = tanggalWib(t);
        return {
          label: new Intl.DateTimeFormat("id-ID", { weekday: "short", timeZone: "Asia/Jakarta" }).format(new Date(t)).replace(".", ""),
          nilai: payments.rows.filter((p) => tanggalWib(p.created_at) === d).reduce((s, p) => s + Number(p.amount), 0),
        };
      });
    }
    if (modeGrafik === "mingguan") {
      return Array.from({ length: 6 }, (_, i) => {
        const minggu = 5 - i;
        const hari = new Set(Array.from({ length: 7 }, (_, k) => tanggalWib(sekarang - (minggu * 7 + k) * satuHari)));
        return {
          label: minggu === 0 ? "Mg ini" : `-${minggu} mg`,
          nilai: payments.rows.filter((p) => hari.has(tanggalWib(p.created_at))).reduce((s, p) => s + Number(p.amount), 0),
        };
      });
    }
    const [y = 2026, m = 1] = bulanWib(sekarang).split("-").map(Number);
    return Array.from({ length: 6 }, (_, i) => {
      const date = new Date(Date.UTC(y, m - 1 - (5 - i), 15));
      const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
      return {
        label: new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: "UTC" }).format(date),
        nilai: payments.rows.filter((p) => bulanWib(p.created_at) === key).reduce((s, p) => s + Number(p.amount), 0),
      };
    });
  }, [modeGrafik, payments.rows, sekarang]);

  const omzetBulanIni = payments.rows
    .filter((p) => tanggalWib(p.created_at).slice(0, 7) === hariIni.slice(0, 7))
    .reduce((s, p) => s + Number(p.amount), 0);
  const targetClient = useQueryClient();
  const sharedTurnover = useQuery({
    queryKey: ['dashboard-shared-turnover'],
    queryFn: readSharedTurnover,
    enabled: Boolean(posisiKode || peran === 'owner'),
    refetchInterval: 20_000,
  });
  const targetImportAttempted = useRef(false);
  const [target, setTarget] = useState<TargetOmzetTahapan>({ standard: 0, bonus: 0 });
  const [targetLegacy, setTargetLegacy] = useState(false);
  useEffect(() => {
    if (peran !== "owner") return;
    const saved = bacaTargetOmzet(window.localStorage);
    setTarget({ standard: saved.standard, bonus: saved.bonus });
    setTargetLegacy(saved.legacy);
  }, [peran]);
  // Migrate a previously confirmed Owner target exactly once if no shared
  // record exists. A legacy single target is not an approved bonus target.
  useEffect(() => {
    if (peran !== 'owner' || !sharedTurnover.isSuccess || sharedTurnover.data.configured
        || targetImportAttempted.current) return;
    targetImportAttempted.current = true;
    const previous = bacaTargetOmzet(window.localStorage);
    if (validasiTargetOmzet(previous.standard, previous.bonus) !== null) return;
    void saveSharedTurnover({ standard: previous.standard, bonus: previous.bonus })
      .then(() => targetClient.invalidateQueries({ queryKey: ['dashboard-shared-turnover'] }))
      .catch(() => { /* Owner can explicitly save through Atur target after backend activation. */ });
  }, [peran, sharedTurnover.isSuccess, sharedTurnover.data?.configured, targetClient]);
  const targetDitampilkan = sharedTurnover.data?.configured
    ? { standard: sharedTurnover.data.standard, bonus: sharedTurnover.data.bonus }
    : peran === 'owner' ? target : { standard: 0, bonus: 0 };
  const realisasiDitampilkan = sharedTurnover.isSuccess
    ? sharedTurnover.data.realisasi : peran === 'owner' ? omzetBulanIni : null;


  const [modal, setModal] = useState<"check_in" | "pengeluaran" | "offer" | "order" | null>(null);
  const [selectedOffer, setSelectedOffer] = useState<string | null>(null);
  const [convertOffer, setConvertOffer] = useState<OfferDetail | null>(null);
  const canQuote = canPreviewBookingQuote("booking", posisiKode, masuk);
  // Reservasi menunggu pembayaran memakai RPC reservation_offers yang sudah aman di LIVE.
  // Jumlah Perlu Tindakan memakai indikator checklist yang sudah ada, bukan data baru.
  const sewaBaruHariIni = useMemo(
    () => countNewStaysToday(transaksi, hariAktivitas),
    [transaksi, hariAktivitas.startIso, hariAktivitas.endIso],
  );
  const aktivitasLengkap = isReceptionistActivity
    ? receptionistActivityToday.isSuccess
    : canReadFullActivity && !transactions.loading && !transactions.error && extendHariIni.isSuccess;
  const statistikAktivitas = isReceptionistActivity
    ? receptionistActivityToday.data ?? null
    : aktivitasLengkap && typeof extendHariIni.data === 'number'
      ? stayActivityTotals(sewaBaruHariIni, extendHariIni.data)
      : null;
  const roomReadState = readPresentation([rooms, transactions]);
  const activityReadState = readPresentation([payments, transactions, guests,
    ...(canReadDashboardExpenses ? [financeExpenses] : [])]);
  const roomReadCaption = roomReadState === 'error' ? 'Kamar belum dapat dimuat.' : 'Memuat kamar…';
  const jenisTamu = !training.is_training && guestVisitsToday.isSuccess && statistikAktivitas
    && guestVisitsToday.data.newGuests + guestVisitsToday.data.returningGuests === statistikAktivitas.newStays
    ? guestVisitsToday.data : null;
  const guestDetailsAllowed = canQuote && dashboardKpiEnabled && Boolean(jenisTamu);
  const selectedGuestVisits = guestDetailsAllowed && guestVisitKind && jenisTamu
    ? (guestVisitKind === 'new' ? jenisTamu.newVisits : jenisTamu.returningVisits) : [];
  const selectedGuestIds = [...new Set(selectedGuestVisits.map(row => row.guest_id))].sort();
  const guestPopupProfiles = useQuery({
    queryKey:['dashboard-guest-popup-profiles', hariAktivitas.key, peran, posisiKode, nama, selectedGuestIds],
    enabled: guestDetailsAllowed && guestVisitKind !== null && selectedGuestIds.length > 0,
    queryFn:async ({signal}) => {
      const profiles: {id:string;full_name:string;phone:string}[] = [];
      for(let i=0;i<selectedGuestIds.length;i+=100) {
        const {data,error}=await supabase.from('guests').select('id,full_name,phone')
          .in('id',selectedGuestIds.slice(i,i+100)).abortSignal(signal);
        if(error) throw error;
        profiles.push(...(data??[]));
      }
      return profiles;
    },
    gcTime:0,
  });
  const roomSlots = roomReadState === 'ready' && !roomTypes.loading && !roomTypes.error
    ? dashboardRoomSlots(kamarAktif, roomTypes.rows, smartSchedule.rows, sekarang, smartSchedule.complete) : null;
  const selectedSlots = roomSlots?.find(group => group.label === roomSlotType)?.slots;
  const activeDailyCounts = dashboardKpiEnabled && dailyTransactionCounts.isSuccess ? dailyTransactionCounts.data : null;
  const {target:targetTransactions, actual:actualTransactions, percentage:transactionPercentage} = dailyTransactionProgress(
    dashboardKpiEnabled && seasonToday.isSuccess ? seasonToday.data : null,
    activeDailyCounts?.walkIn ?? null, activeDailyCounts?.booking ?? null,
    dashboardKpiEnabled && aktivitasLengkap ? statistikAktivitas?.extendEvents ?? null : null,
  );
  useEffect(() => {
    if (!dashboardKpiEnabled || !canQuote) {setGuestVisitKind(null);setRoomSlotType(null);}
  },[dashboardKpiEnabled,canQuote]);
  const statistik: Kpi[] = canQuote ? [
    {
      label: "Kamar Terisi",
      nilai: roomReadState === "ready" ? String(jumlahTerisi) : "—",
      catatan: roomReadState === "ready" ? `dari ${kamarAktif.length} kamar` : roomReadCaption,
      ikon: BedDouble,
      varian: "emas",
      ...(roomReadState === "ready" ? { cincin: persenTerisi } : {}),
    },
    {
      label: "Perlu Tindakan",
      nilai: roomReadState !== 'ready' || housekeepingChecklists.loading || indikator.perluTindakan === null ? "—" : String(indikator.perluTindakan),
      catatan: "kamar butuh perhatian",
      ikon: Info,
      varian: "amber",
    },
  ] : [
    {
      label: "Booking Aktif",
      nilai: roomReadState === "ready" ? String(bookingAktif.length) : "—",
      catatan: "menunggu kedatangan",
      ikon: CalendarDays,
      varian: "emas",
    },
    {
      label: "Kamar Terisi",
      nilai: roomReadState === "ready" ? String(jumlahTerisi) : "—",
      catatan: roomReadState === "ready" ? `dari ${kamarAktif.length} kamar` : roomReadCaption,
      ikon: BedDouble,
      varian: "emas",
      ...(roomReadState === "ready" ? { cincin: persenTerisi } : {}),
    },
    {
      label: "Perlu Dibersihkan",
      nilai: roomReadState === "ready" ? String(jumlahPerlu) : "—",
      catatan: "setelah Check-out",
      ikon: Brush,
      varian: "amber",
    },
  ];
  const refreshSemua = async () => {
    await Promise.all([transactions.refresh(), rooms.refresh(), payments.refresh(), guests.refresh()]);
  };

  const bolehAksiTransaksi = !["housekeeping", "investor", "inspector"].includes(posisiKode ?? "");
  const totalPemasukanHariIni = komposisi.reduce((t, k) => t + k.nominal, 0);
  const jamSekarang = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(sekarang));
  const bulanSingkat = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sept", "Okt", "Nov", "Des"];
  const tanggalPanjang = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "numeric", year: "numeric", timeZone: "Asia/Jakarta" })
    .formatToParts(new Date(sekarang))
    .map((bagian) => bagian.type === "month" ? bulanSingkat[Number(bagian.value) - 1] : bagian.value.replaceAll("/", " "))
    .join("");
  const { mode: modeTampilan } = useModeTampilan();
  const cari = kataCari.trim().toLowerCase();
  const hasilTransaksi = cari ? transaksi.filter((t) => {
    const tamu = guests.rows.find((g) => g.id === t.guest_id);
    return [t.transaction_number, tamu?.phone].some((nilai) => nilai?.toLowerCase().includes(cari));
  }).slice(0, 8) : [];
  const hasilHk = cari ? housekeepingHistory.rows.filter((h) => h.job_number?.toLowerCase().includes(cari)).filter((h, i, rows) => rows.findIndex((r) => r.job_number === h.job_number) === i).slice(0, 8) : [];
  const hasilPengeluaran = cari && canReadDashboardExpenses ? pengeluaranRows.filter((e) => e.expense_number?.toLowerCase().includes(cari)).slice(0, 8) : [];

  return (
    <Kerangka judul="Ringkasan" penuh>
      <div className="db-dashboard-root relative isolate">
        {/* Panorama kota malam selebar layar, menyatu ke latar */}
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[440px] overflow-hidden sm:h-[520px]" aria-hidden="true">
          <img data-testid="panorama-dashboard" src={modeTampilan === 'pagi' ? panoramaPagi.url : panorama.url} alt="" fetchPriority="high" width={1672} height={941} className="h-full w-full object-cover object-center" />
          <div className="db-panorama-text-overlay absolute inset-0" />
          <div className="db-panorama-halo absolute inset-0 mix-blend-screen" />
          <div className="db-panorama-top-shade absolute inset-0 bg-gradient-to-b from-background/30 via-transparent to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-b from-transparent via-background/70 to-background" />
        </div>

        <div className="px-4 pb-10 pt-5 sm:px-6 lg:px-8 2xl:px-10">
          {/* Tanggal paling atas, disusul pencarian sebelum panel Aksi Cepat. */}
          <div className="flex flex-col items-stretch gap-3 sm:items-start">
            <MobileDashboardGreeting greeting={salamWaktu(jamSekarang)} role={posisi || "Pengguna"} date={tanggalPanjang} time={jamSekarang} />
            <div className="hidden w-full items-center justify-between gap-3 sm:flex">
              <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-full border border-gold/25 bg-background/55 px-3 py-2 text-xs backdrop-blur-md sm:gap-3 sm:px-4 sm:text-sm">
                <CalendarDays className="size-4 shrink-0 text-gold" aria-hidden="true" />
                <time className="font-medium capitalize whitespace-nowrap">{tanggalPanjang}</time>
                <span className="h-4 w-px bg-gold/30" aria-hidden="true" />
                <span className="font-semibold tabular-nums text-gold-light">{jamSekarang} WIB</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <PintasanModeTampilan />
                <div className="hidden lg:block"><MenuProfil /></div>
              </div>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); setKataCari(pencarian); }} className="hidden sm:flex w-full min-w-0 items-center gap-2 rounded-full border border-gold/25 bg-background/65 py-1.5 pl-4 pr-1.5 backdrop-blur-md sm:max-w-[26.5rem]">
              <Search className="size-4 shrink-0 text-foreground/90" aria-hidden="true" />
              <input aria-label="Pencarian Dashboard" placeholder="Cari Transaksi dan Tamu...." value={pencarian} onChange={(e) => { setPencarian(e.target.value); if (!e.target.value.trim()) setKataCari(""); }} className="h-8 w-full min-w-0 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-gold/50" />
              <Button type="submit" size="sm" className="shrink-0 rounded-full px-4"><Search className="size-4" />Cari</Button>
            </form>
          </div>
          {/* Sapaan */}
          <header className="mt-3 max-w-3xl sm:mt-10">
            <p className="mt-2 hidden text-base text-foreground/90 sm:block sm:text-lg">{salamWaktu(jamSekarang)}, <span className="font-semibold text-gold-light">{posisi || "Pengguna"}</span></p>
            <h1 className="mt-1 font-serif text-[2.1rem] font-bold leading-[1.05] tracking-tight sm:text-5xl 2xl:text-[3.6rem]">
              <span className="db-dashboard-title bg-gradient-to-b from-gold-light to-gold bg-clip-text text-transparent">Dashboard Operasional</span>
            </h1>
            <p className="db-dashboard-subtitle mt-3 text-sm font-medium leading-relaxed sm:text-base">Pantau kamar, kedatangan tamu, dan aktivitas operasional hari ini dalam satu tampilan.</p>
          </header>

          {/* On phones the search follows the greeting and sits immediately above Quick Actions. */}
          <div className="mt-4 sm:hidden"><form onSubmit={(e) => { e.preventDefault(); setKataCari(pencarian); }} className="flex w-full min-w-0 items-center gap-2 rounded-full border border-gold/25 bg-background/65 py-1.5 pl-4 pr-1.5 backdrop-blur-md sm:max-w-[26.5rem]">
              <Search className="size-4 shrink-0 text-foreground/90" aria-hidden="true" />
              <input aria-label="Pencarian Dashboard" placeholder="Cari Transaksi dan Tamu...." value={pencarian} onChange={(e) => { setPencarian(e.target.value); if (!e.target.value.trim()) setKataCari(""); }} className="h-8 w-full min-w-0 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-gold/50" />
              <Button type="submit" size="sm" className="shrink-0 rounded-full px-4"><Search className="size-4" />Cari</Button>
            </form></div>
          {cari && (
            <section aria-label="Hasil pencarian" className="panel-mewah mt-3 p-4">
              <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Hasil pencarian</h2><Button variant="ghost" size="icon" aria-label="Tutup pencarian" onClick={() => { setKataCari(""); setPencarian(""); }}><X /></Button></div>
              <ul className="divide-y divide-border text-sm">
                {hasilTransaksi.map((t) => <li key={t.id}><Button variant="ghost" className="h-auto w-full justify-start whitespace-normal py-3 text-left" onClick={() => setDetailTransactionId(t.id)}><Receipt className="text-gold" /><span className="font-mono text-gold">{t.transaction_number}</span> — {guests.rows.find((g) => g.id === t.guest_id)?.full_name ?? "Tamu"}</Button></li>)}
                {hasilHk.map((h) => <li key={h.id}><Link to="/housekeeping" search={{ bagian: "riwayat" }} className="flex items-center gap-2 py-3 text-gold-light"><Sparkles className="size-4" />{h.job_number} — Kamar {kamar.find((r) => r.id === h.room_id)?.room_number ?? "—"}</Link></li>)}
                {hasilPengeluaran.map((e) => <li key={e.id}><Link to="/keuangan" search={{ view: 'Pengeluaran' }} className="flex items-center gap-2 py-3 text-gold-light"><ArrowUpRight className="size-4" />{e.expense_number} — {e.category} · {rupiah(e.amount)}</Link></li>)}
              </ul>
              {roomReadState === "ready" && activityReadState === "ready" && hasilTransaksi.length + hasilHk.length + hasilPengeluaran.length === 0 && <p className="py-3 text-sm text-muted-foreground">Tidak ada hasil pada data yang dapat Anda akses.</p>}
            </section>
          )}


          {/* KPI + Aksi Cepat */}
          <div className={`db-top-kpi-layout mt-4 grid grid-cols-1 items-start gap-4 sm:mt-7 ${canQuote ? 'db-top-kpi-desktop' : 'sm:grid-cols-2 xl:grid-cols-[minmax(300px,1.25fr)_repeat(3,minmax(0,1fr))]'}`}>
            <section className="panel-mewah min-w-0 p-4" aria-labelledby="judul-aksi-cepat">
              <h2 id="judul-aksi-cepat" className="flex items-center gap-3 text-sm font-semibold tracking-[0.2em] text-gold"><BellRing className="size-5" strokeWidth={1.6} aria-hidden="true" /><span className="text-foreground">AKSI CEPAT</span><span className="h-px flex-1 bg-gradient-to-r from-gold/50 to-transparent" aria-hidden="true" /></h2>
              {bolehAksiTransaksi ? (
                <div className="mt-4 grid grid-cols-2 gap-2 sm:gap-2.5">
                  <TombolAksi ikon={LogIn} judul="CHECK-IN" utama rapat={canQuote} onClick={() => setModal("check_in")} />
                  {canQuote && <TombolAksi ikon={CalendarPlus} judul="RESERVASI" rapat onClick={() => setModal("offer")} />}
                  <TombolAksi ikon={ReceiptText} judul="EXPENSE" rapat={canQuote} onClick={() => setModal("pengeluaran")} />
                  {canChangeFnbStock(peran,posisiKode,training.is_training)&&<TombolAksi ikon={UtensilsCrossed} judul="ORDER" rapat={canQuote} onClick={() => setModal("order")} />}
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  {posisiKode === "housekeeping" || posisiKode === "inspector" ? (
                    <Link to="/housekeeping" className="flex items-center gap-2 rounded-lg border border-gold/25 bg-navy-deep/70 px-3 py-4 text-sm font-semibold transition hover:border-gold/60">
                      <Sparkles className="h-5 w-5 text-gold" /> Housekeeping
                    </Link>
                  ) : null}
                  <Link to="/kamar" className="flex items-center gap-2 rounded-lg border border-gold/25 bg-navy-deep/70 px-3 py-4 text-sm font-semibold transition hover:border-gold/60">
                    <Clock3 className="h-5 w-5 text-gold" /> Status Kamar
                  </Link>
                </div>
              )}
            </section>
            {canQuote ? (
              <div className="db-stay-kpis">
                <div className="db-stay-mini-stack !grid-rows-1">
                  {canChangeFnbStock(peran,posisiKode,training.is_training) ? <DashboardFnbSummary /> : <OfferQueue compact selected={selectedOffer} select={setSelectedOffer}
                    owner={posisiKode === "owner"} conversionAllowed={!training.is_training}
                    convert={offer => { setSelectedOffer(null); setConvertOffer(offer); }} />}
                </div>
                <article className="db-stay-activity panel-mewah" aria-label="Rincian aktivitas hari ini">
                  <header className="db-kpi-heading db-activity-heading">
                    <Activity aria-hidden="true" /><h2>Rincian Aktivitas Hari Ini</h2>
                    <div className="db-season-line" role="status" data-season={seasonToday.isSuccess ? (isNewYearPricing(hariAktivitas.key+'T00:00:00+07:00')?'new_year':seasonToday.data) : 'unknown'}>
                      {seasonToday.isSuccess ? (isNewYearPricing(hariAktivitas.key+'T00:00:00+07:00') ? <span className="db-season-wordmark">{NEW_YEAR_SEASON}</span> : <span className="db-season-wordmark">WEEK<span>{seasonToday.data === 'weekend' ? 'END' : 'DAY'}</span></span>) : <span className="db-season-unavailable">Season belum tersedia</span>}
                    </div>
                  </header>
                  <div className="db-activity-main db-transactions-main">
                    {transactionPercentage !== null && <OccupancyRing percentage={transactionPercentage} label="target transaksi" />}
                    <div className="db-occupancy-count">
                      <strong className="db-activity-total tabular-nums">
                        {actualTransactions ?? '—'}<span className="db-occupancy-capacity"> / {targetTransactions ?? '—'}</span>
                      </strong>
                      <p className="db-activity-caption">Jumlah Transaksi</p>
                    </div>
                  </div>
                  <div className="db-activity-splits db-kpi-tiles" aria-label="Kunjungan tamu menurut riwayat check-in">
                    <button type="button" disabled={!guestDetailsAllowed} onClick={() => setGuestVisitKind('new')} aria-haspopup="dialog"><span><UserPlus aria-hidden="true"/>Tamu Baru</span><b className="tabular-nums">{jenisTamu?.newGuests ?? '—'}</b></button>
                    <button type="button" disabled={!guestDetailsAllowed} onClick={() => setGuestVisitKind('returning')} aria-haspopup="dialog"><span><Users aria-hidden="true"/>Tamu Lama</span><b className="tabular-nums">{jenisTamu?.returningGuests ?? '—'}</b></button>
                  </div>
                </article>
                <div className="db-occupancy-card">
                  <article className="db-occupancy-detail panel-mewah" aria-label="Kamar terisi">
                    <header className="db-kpi-heading"><BedDouble aria-hidden="true" /><h2>Kamar Terisi</h2></header>
                    <div className="db-occupancy-main">
                      {roomReadState === 'ready' && <OccupancyRing percentage={persenTerisi} />}
                      <div className="db-occupancy-count">
                        <strong className="db-activity-total tabular-nums">
                          {roomReadState === 'ready' ? jumlahTerisi : '—'}
                          {roomReadState === 'ready' && <span className="db-occupancy-capacity"> / {kamarAktif.length}</span>}
                        </strong>
                        <p className="db-activity-caption">{roomReadState === 'ready' ? 'Jumlah kamar' : roomReadCaption}</p>
                      </div>
                    </div>
                    <div className="db-occupancy-tiles db-kpi-tiles" aria-label="Kamar siap disewa menurut tipe">
                      {dashboardRoomTypeLabels.map((label, index) => {
                        const slots=roomSlots?.[index]?.slots;
                        return <button type="button" key={label} disabled={!slots?.length} onClick={() => setRoomSlotType(label)} aria-haspopup="dialog" title={slots ? slots.length ? `Lihat slot ${label}` : `Tidak ada kamar ${label} siap disewa` : "Jadwal belum terverifikasi"}>
                          <span>{label}</span><b className="tabular-nums">{slots ? slots.length : '—'}</b>
                        </button>;
                      })}
                    </div>
                  </article>
                </div>
              </div>
            ) : (
              statistik.map((item) => <KartuKpi key={item.label} item={item} />)
            )}
          </div>
          {/* Tabel kamar (kiri) + Transaksi terbaru (kanan) */}
          <div className="db-room-transactions-row mt-5 grid grid-cols-1 items-stretch gap-5 xl:grid-cols-[minmax(0,1.95fr)_minmax(320px,1fr)]">
            <section className="panel-mewah db-panel-operasional db-room-status-panel flex min-w-0 flex-col overflow-hidden" aria-labelledby="judul-status-kamar">
              <div className="db-room-status-heading flex flex-wrap items-center justify-between gap-x-3 gap-y-3 px-4 pb-3 pt-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="ikon-bulat size-10 shrink-0 text-gold"><BedDouble className="size-5" strokeWidth={1.6} /></span>
                  <div className="min-w-0">
                    <h2 id="judul-status-kamar" className="font-serif text-lg font-semibold leading-tight">Status Kamar <span className="text-gold-light">(Real-time)</span></h2>
                    <p className="db-analytics-matched-subtitle text-xs text-muted-foreground">Pantau check-in, check-out, dan sisa waktu kamar</p>
                  </div>
                </div>
                <div aria-label="Indikator status kamar" className="db-room-status-indicators flex max-w-full flex-wrap items-center justify-start gap-1.5 sm:ml-auto sm:justify-end">
                  {indikatorStatus.map((status) => (
                    <span
                      key={status.label}
                      title={status.judul}
                      className="inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-full border bg-navy-deep/70 px-2 text-[10px] font-medium leading-none"
                      style={{ borderColor: `color-mix(in oklab, ${status.warna} 32%, transparent)` }}
                    >
                      <span className="size-1.5 shrink-0 rounded-full" style={{ background: status.warna }} aria-hidden="true" />
                      <span className="whitespace-nowrap text-foreground/85">{status.label}</span>
                      <span className="font-bold tabular-nums" style={{ color: status.warna }}>{roomReadState !== "ready" || status.label === "Perlu Tindakan" && housekeepingChecklists.loading ? "—" : status.nilai ?? "—"}</span>
                    </span>
                  ))}
                </div>
              </div>
              {dashboardMessage && (
                <p role="status" className="mx-5 mb-3 rounded-xl border border-border bg-secondary px-3 py-2 text-sm sm:mx-6">{dashboardMessage}</p>
              )}
              {bookingPeringatan.length > 0 && (
                <div role="status" className="mx-5 mb-3 space-y-1 rounded-xl border border-gold/25 bg-gold/10 px-3 py-2 text-xs sm:mx-6">
                  {bookingPeringatan.map(({ item, status }) => <p key={item.id}><span className={`font-bold ${status?.kelas}`}>{status?.label}</span> · {guests.rows.find((guest) => guest.id === item.guest_id)?.full_name ?? "Tamu"} · <span className="font-mono text-gold">{item.transaction_number}</span></p>)}
                </div>
              )}
              {overtimePerluTindakan.length > 0 && (
                <button type="button" onClick={(event) => setOvertimeNoticeTrigger(event.currentTarget)} aria-label={'Lihat keterangan ' + overtimePerluTindakan.length + ' kamar yang perlu tindakan'} className="mx-5 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-bahaya-foreground/30 bg-bahaya-foreground/5 px-3 py-2 text-left transition-colors hover:bg-bahaya-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold sm:mx-6">
                  <span className="text-xs font-bold text-bahaya-foreground">PERLU TINDAKAN · {overtimePerluTindakan.length} kamar overtime lebih dari 120 menit</span>
                  <span className="text-xs text-muted-foreground">Kamar {overtimePerluTindakan.map(({ room }) => room?.room_number ?? "—").join(", ")} · Klik untuk lihat keterangan</span>
                </button>
              )}
              {statusKamarBaris.length > 0 && (
                <div className="db-mobile-scroll-nav mx-4" role="group" aria-label="Navigasi horizontal tabel Status Kamar">
                  <span>Geser tabel untuk melihat kolom lainnya</span>
                  <div className="db-mobile-scroll-nav-buttons">
                    <Button type="button" variant="outline" size="icon" aria-label="Geser Status Kamar ke kiri" onClick={() => geserTabel('kamar', -1)}><ChevronLeft className="size-4" /></Button>
                    <Button type="button" variant="outline" size="icon" aria-label="Geser Status Kamar ke kanan" onClick={() => geserTabel('kamar', 1)}><ChevronRight className="size-4" /></Button>
                  </div>
                </div>
              )}
              {roomReadState !== "ready" || statusKamarBaris.length === 0 ? (
                <div className="db-room-status-empty mx-4 mb-4 flex min-w-0 flex-1 items-center justify-center rounded-xl border border-dashed border-gold/25 bg-navy-deep/50 px-4 py-8 text-center sm:mx-5 sm:px-6">
                  <div className="flex max-w-xl flex-col items-center justify-center">
                    <BedDouble className="size-8 shrink-0 text-gold/60" strokeWidth={1.4} aria-hidden="true" />
                    <h3 role={roomReadState === "error" ? "alert" : "status"} className="mt-3 font-serif text-lg font-semibold leading-snug">
                      {roomReadState !== "ready" ? roomReadCaption : adaKondisiKamarLain ? "Tidak ada kamar terisi atau Booking yang perlu dipantau" : "Belum ada kamar yang perlu dipantau saat ini"}
                    </h3>
                    <p className="mt-2 max-w-lg text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {roomReadState !== "ready" ? "Jumlah dan status kamar ditampilkan setelah data berhasil dimuat." : adaKondisiKamarLain
                        ? "Kamar yang sedang dibersihkan dapat dipantau melalui Housekeeping. Hasil checklist yang memerlukan tindak lanjut juga tersedia di sana."
                        : "Status kamar terisi, booking, terlambat, toleransi, dan overtime akan muncul di sini secara real-time."}
                    </p>
                  </div>
                </div>
              ) : (
                <div ref={roomTableScroll} className="db-room-status-table mx-4 mb-4 min-h-0 min-w-0 flex-1 flex flex-col overflow-x-auto overflow-y-hidden rounded-lg tabel-krem shadow-lg" role="region" tabIndex={0} aria-label="Daftar kamar terisi dan booking hari ini, dapat digeser kiri dan kanan">
  <div className="db-room-status-table-inner flex min-h-0 w-full flex-1 flex-col">
    <div className="db-room-table-head shrink-0 overflow-hidden" aria-hidden="true">
      <table className="pemisah-kolom db-room-status-grid w-full table-fixed text-center text-xs font-semibold [&_th]:text-center [&_td]:text-center">
        <colgroup>
                      <col className="w-[38px]" />
                      <col className="w-[89px]" />
                      <col className="w-[62px]" />
                      <col />
                      <col className="w-[126px]" />
                      <col className="w-[66px]" />
                      <col className="w-[52px]" />
                      <col className="w-[52px]" />
                      <col className="w-[90px]" />
                      <col className="w-[164px]" />
                    </colgroup>
        <thead className="bg-navy-deep text-[11px] [&_th]:normal-case [&_th]:tracking-normal [&_th]:text-foreground [&_th]:font-bold">
                      <tr className="border-b border-gold/20">
                        <th scope="col" className="px-1 py-2 font-semibold" title="Alarm Visual Status">AVS</th>
                        <th scope="col" className="px-1 py-2 font-semibold">Tipe Kamar</th>
                        <th scope="col" className="px-1 py-2 font-semibold">No. Kamar</th>
                        <th scope="col" className="px-1 py-2 font-semibold">Nama Tamu</th>
                        <th scope="col" className="px-1 py-2 font-semibold">ID Transaksi</th>
                        <th scope="col" className="px-1 py-2 font-semibold">Kode Paket</th>
                        <th scope="col" className="px-1 py-2 whitespace-nowrap font-semibold">CI</th>
                        <th scope="col" className="px-1 py-2 whitespace-nowrap font-semibold">CO</th>
                        <th scope="col" className="px-1 py-2 font-semibold">Timer</th>
                        <th scope="col" className="px-1 py-2 text-center font-semibold">Aksi</th>
                      </tr>
                    </thead>
      </table>
    </div>
    <div className="db-room-table-scroll min-h-0 flex-1 overflow-y-auto" role="region" tabIndex={0} aria-label="Daftar kamar terisi dan booking hari ini">
      <table className="pemisah-kolom db-room-status-grid w-full table-fixed text-center text-xs font-semibold [&_th]:text-center [&_td]:text-center">
        <colgroup>
                      <col className="w-[38px]" />
                      <col className="w-[89px]" />
                      <col className="w-[62px]" />
                      <col />
                      <col className="w-[126px]" />
                      <col className="w-[66px]" />
                      <col className="w-[52px]" />
                      <col className="w-[52px]" />
                      <col className="w-[90px]" />
                      <col className="w-[164px]" />
                    </colgroup>
        <thead className="sr-only">
                      <tr className="border-b border-gold/20">
                        <th scope="col" className="px-1 py-2 font-semibold" title="Alarm Visual Status">AVS</th>
                        <th scope="col" className="px-1 py-2 font-semibold">Tipe Kamar</th>
                        <th scope="col" className="px-1 py-2 font-semibold">No. Kamar</th>
                        <th scope="col" className="px-1 py-2 font-semibold">Nama Tamu</th>
                        <th scope="col" className="px-1 py-2 font-semibold">ID Transaksi</th>
                        <th scope="col" className="px-1 py-2 font-semibold">Kode Paket</th>
                        <th scope="col" className="px-1 py-2 whitespace-nowrap font-semibold">CI</th>
                        <th scope="col" className="px-1 py-2 whitespace-nowrap font-semibold">CO</th>
                        <th scope="col" className="px-1 py-2 font-semibold">Timer</th>
                        <th scope="col" className="px-1 py-2 text-center font-semibold">Aksi</th>
                      </tr>
                    </thead>
<tbody className="divide-y divide-gold/10">
                      {statusKamarBaris.map(({ room, roomType, terisi, booking, bookingBerikutnya }) => {
                        const item = terisi?.transaksi ?? booking;
                        const gap = roomGapBeforeNextBooking(room, smartSchedule.rows, sekarang,
                          smartSchedule.complete && !rooms.loading && !rooms.error);
                        const gapForRow = gap && (gap.projected ? Boolean(terisi) : booking?.id === gap.bookingId) ? gap : null;
                        const guest = terisi?.guest ?? guests.rows.find((guestItem) => guestItem.id === booking?.guest_id);
                        const sisa = terisi ? formatSisaWaktu(item?.ends_at ?? null, sekarang) : booking?.scheduled_check_in && booking?.scheduled_check_out ? formatStatusBooking(booking.scheduled_check_in, booking.scheduled_check_out, sekarang) : null;
                        // AVS visual only: 15 minutes after CO is yellow grace.
                        // Charge eligibility, server overtime and booked dates stay unchanged.
                        const avsState = roomAvsPresentation(Boolean(terisi), terisi ? item?.ends_at : null, sekarang, sisa?.status);
                        const labelStatus = {
                          occupied: "Terisi",
                          grace: "Toleransi 15 menit",
                          overtime: "Overtime",
                          booking: "Booking",
                          late: "Terlambat Datang",
                          expired: "Booking belum ditangani",
                          unknown: "Status belum tersedia",
                        }[avsState];
                        const labelTimerStatus = {
                          occupied: "Terisi",
                          grace: "Toleransi",
                          overtime: "Overtime",
                          booking: "Booking",
                          late: "Terlambat",
                          expired: "Perlu Tindakan",
                          unknown: "Status",
                        }[avsState];
                        const batasTimer = terisi ? item?.ends_at : sisa?.status === "booking" ? item?.scheduled_check_in : item?.scheduled_check_out;
                        const packageItem = item ? packages.rows.find((p) => p.id === item.package_id) : undefined;
                        const phoneValid = Boolean(whatsAppReservationRecipient(guest?.phone ?? ""));
                        const checkoutReason = terisi && item ? checkoutDisabledReason(item, room) : "Booking belum Check-in.";
                        const stayActionAllowed = Boolean(item && (terisi || (booking && booking.scheduled_check_out && Date.parse(booking.scheduled_check_out)>sekarang && !rooms.loading && !roomTypes.loading && !packages.loading && !rooms.error && !roomTypes.error && !packages.error)) && checkoutRoleAllowed && !training.is_training && !isCheckoutTraining && !item.demo_archived_at && checkingOutId === null);
                        const checkoutDisabled = !terisi || !item || Boolean(checkoutReason) || checkingOutId !== null;
                        // Route the Booking action to its existing settlement/check-in modal.
                        // The room must be READY after Housekeeping; never treat this as walk-in.
                        // A dirty booked room may be changed to another READY room of
                        // the selected type before Check-in, using the unified Booking revision.
                        const bookingCheckInReason = !terisi && booking
                          ? !checkoutRoleAllowed ? "Role ini tidak memiliki akses Check-in."
                            : room.status !== "ready" ? "Kamar belum READY. Selesaikan Housekeeping sebelum Check-in."
                            : !booking.scheduled_check_in || !booking.scheduled_check_out ? "Jadwal Booking perlu diverifikasi."
                            : sisa?.status === "expired" ? "Booking sudah kedaluwarsa. Perlu tindakan."
                            : ""
                          : "";
                        return (
                          <tr key={`${room.id}:${item?.id ?? 'tanpa-transaksi'}`} className={`transition hover:bg-gold/[0.04] ${!terisi && booking ? 'db-room-booking-upcoming' : ''}`}>
                            <td className="px-1 py-2">
                              <span className="db-room-avs" role="img" data-state={avsState}
                                aria-label={`Status kamar: ${labelStatus}`}
                                title={`${labelStatus} · Kamar ${room.room_number}`}>
                                <span className="db-room-avs-light" aria-hidden="true" />
                              </span>
                            </td>
                            <td className="px-1 py-2 font-semibold leading-snug" title={roomType?.name}>
                              {roomType?.name || "—"}
                            </td>
                            <td className={`px-1 py-2${bookingBerikutnya ? " db-room-number-has-followup" : ""}`}>
                              <div className="db-room-number-wrap">
                                {bookingBerikutnya ? (
                                  <span className="db-room-followup-badge" role="img"
                                    aria-label={`Kamar ${room.room_number} memiliki Booking lanjutan: ${tanggalWaktuKamarWib(bookingBerikutnya.scheduled_check_in ?? bookingBerikutnya.created_at)}`}
                                    title={`Ada Booking lanjutan: ${tanggalWaktuKamarWib(bookingBerikutnya.scheduled_check_in ?? bookingBerikutnya.created_at)}`}>
                                    <span className="db-room-number font-bold tabular-nums">{room.room_number}</span>
                                  </span>
                                ) : (
                                  <span className="db-room-number font-bold tabular-nums">{room.room_number}</span>
                                )}
                              </div>
                            </td>
                            <td className="px-1 py-2">
                              {guest
                                ? <p className="db-room-guest truncate font-semibold uppercase" title={guest.full_name}>{guest.full_name}</p>
                                : <span className="text-muted-foreground">—</span>}
                            </td>
                            <td className="px-1 py-2">
                              {item
                                ? <Button type="button" variant="link"
                                    className="db-room-trx-link h-auto max-w-full whitespace-nowrap rounded-full px-2 py-1 font-bold leading-snug"
                                    aria-label={`Lihat detail transaksi ${item.transaction_number}`}
                                    onClick={() => setDetailTransactionId(item.id)}>
                                    {item.transaction_number}
                                  </Button>
                                : <span className="text-muted-foreground">—</span>}
                            </td>
                            <td className="px-1 py-2">
                              {item ? <span className="font-bold">{kodePaket(packageItem?.name)}</span>
                                : <span className="text-muted-foreground">—</span>}
                            </td>
                            <td className="px-1 py-2 tabular-nums">
                              {((terisi ? item?.started_at : item?.scheduled_check_in) ?? null)
                                ? <time dateTime={(terisi ? item?.started_at : item?.scheduled_check_in) ?? undefined}
                                    className="db-room-time-cell"
                                    title={`Check-in ${terisi ? 'aktual' : 'Booking'}: ${tanggalWaktuKamarWib(terisi ? item?.started_at : item?.scheduled_check_in)}`}>
                                    <span>{jamWib((terisi ? item?.started_at : item?.scheduled_check_in)!)}</span>
                                    <span className="db-room-time-date">{tanggalRingkasKamarWib(terisi ? item?.started_at : item?.scheduled_check_in)}</span>
                                  </time>
                                : "—"}
                            </td>
                            <td className="px-1 py-2 tabular-nums">
                              {((terisi ? item?.ends_at : item?.scheduled_check_out) ?? null)
                                ? <time dateTime={(terisi ? item?.ends_at : item?.scheduled_check_out) ?? undefined}
                                    className="db-room-time-cell"
                                    title={labelCheckoutKamar(item?.ends_at, item?.scheduled_check_out, Boolean(terisi))}>
                                    <span>{jamWib((terisi ? item?.ends_at : item?.scheduled_check_out)!)}</span>
                                    <span className="db-room-time-date">{tanggalRingkasKamarWib(terisi ? item?.ends_at : item?.scheduled_check_out)}</span>
                                  </time>
                                : "—"}
                            </td>
                            <td className="px-1 py-2">
                              {sisa ? (
                                <div className="db-room-timer-cell" data-state={avsState}>
                                  <span className={`db-room-timer whitespace-nowrap font-extrabold leading-none tabular-nums db-room-timer-${avsState}`}
                                    style={{ fontVariantNumeric: "tabular-nums lining-nums" }}>
                                    {formatTimerKamar(batasTimer ?? null, sekarang)}
                                  </span>
                                  <span className="db-room-timer-label">{labelTimerStatus}</span>
                                  {gapForRow && <span className="db-room-timer-label" title={`Booking berikutnya: ${tanggalWaktuKamarWib(new Date(gapForRow.nextBookingMs).toISOString())}`}>
                                    {gapForRow.projected ? "Est. slot" : "Slot"} {Math.floor(gapForRow.minutes / 60)}j {gapForRow.minutes % 60}m
                                  </span>}
                                </div>
                              ) : <span className="text-muted-foreground">—</span>}
                            </td>
                            <td className="px-1 py-2">
                              <div className="db-room-actions flex justify-center gap-1">
                                  <IkonAksi
                                    label={!stayActionAllowed ? "Tindakan tidak tersedia" : terisi ? "Penyesuaian" : "Tindakan Booking"}
                                    disabled={!stayActionAllowed}
                                    kelas={terisi ? "db-room-stay-transfer-action text-gold-krem" : "db-booking-transfer-action text-gold-krem"}
                                    onClick={() => { if (item) setStayActionId(item.id); }}
                                  ><SlidersHorizontal className="h-4 w-4" /></IkonAksi>
                                  <IkonAksi
                                    label={phoneValid ? "Hubungi tamu via WhatsApp" : "WhatsApp tidak tersedia"}
                                    disabled={!phoneValid}
                                    kelas="text-siap-foreground"
                                    onClick={() => {
                                      if (!item || !guest?.phone || !phoneValid) return;
                                      if (smartContactAllowed.current) void contactRoom(item, "room");
                                      else openWhatsApp(guest.phone);
                                    }}
                                  ><svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true"><path d="M20.52 3.48A11.9 11.9 0 0 0 12.05 0C5.46 0 .1 5.36.1 11.95c0 2.1.55 4.16 1.6 5.98L0 24l6.23-1.63a11.96 11.96 0 0 0 5.82 1.49h.01c6.58 0 11.94-5.36 11.94-11.95 0-3.2-1.24-6.2-3.48-8.43ZM12.05 21.85a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.7.97.99-3.61-.24-.37a9.87 9.87 0 0 1-1.51-5.3c0-5.48 4.46-9.94 9.94-9.94a9.87 9.87 0 0 1 7.03 2.91 9.87 9.87 0 0 1 2.91 7.03c0 5.48-4.46 9.94-9.94 9.94Zm5.45-7.44c-.3-.15-1.77-.87-2.04-.97-.28-.1-.48-.15-.68.15-.2.3-.77.97-.95 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.48-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.89 1.22 3.09c.15.2 2.1 3.2 5.08 4.49.71.31 1.27.5 1.7.64.71.22 1.36.19 1.87.12.57-.09 1.77-.73 2.02-1.43.25-.7.25-1.3.17-1.43-.07-.12-.27-.2-.57-.35Z" /></svg></IkonAksi>

                                  <IkonAksi
                                    label={terisi ? "Tamu sudah Check-in" : booking ? bookingCheckInReason || "Check-in Booking" : "Check-in tidak tersedia"}
                                    disabled={Boolean(terisi) || !booking || Boolean(bookingCheckInReason)}
                                    kelas="db-booking-checkin-action text-terisi-foreground"
                                    onClick={() => { if (!terisi && booking && !bookingCheckInReason) setBookingCheckInId(booking.id); }}
                                  ><LogIn className="h-4 w-4" /></IkonAksi>
                                  <IkonAksi
                                    label={checkoutDisabled ? checkoutReason || "Check-out sedang diproses" : "Check-out"}
                                    disabled={checkoutDisabled}
                                    kelas="text-bahaya-foreground"
                                    onClick={() => { if (item) void checkOut(item.id); }}
                                  ><LogOut className="h-4 w-4" /></IkonAksi>
                                  <ReceiptDashboardButton key={item?.id ?? room.id} transactionNumber={item?.transaction_number ?? ""}
                                    disabled={!item || !masuk || !checkoutRoleAllowed || training.is_training || isCheckoutTraining || !["NONE", "PASSED"].includes(training.status) || Boolean(item.demo_archived_at)}
                                    onStatus={message => setDashboardMessage(message ? `${item?.transaction_number ?? ""}: ${message}` : "")} />
                                  {!terisi && booking && posisiKode === "owner" && sisa?.status === "expired" ? <IkonAksi
                                    label="Owner: Koreksi Booking yang sudah benar-benar Check-out"
                                    kelas="text-gold-krem"
                                    onClick={() => setBookingCheckInId(booking.id)}
                                  ><History className="h-4 w-4" /></IkonAksi>
                                  : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
    </div>
  </div>
</div>
              )}
            </section>

            {/* Transaksi terbaru */}
            <section className="panel-mewah db-panel-operasional db-recent-transactions-panel flex min-h-0 min-w-0 flex-col overflow-hidden" aria-labelledby="judul-trx-terbaru">
              <div className="db-room-status-heading flex flex-wrap items-center justify-between gap-x-3 gap-y-3 px-4 pb-3 pt-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="ikon-bulat size-10 shrink-0 text-gold"><FileText className="size-5" strokeWidth={1.6} /></span>
                  <div className="min-w-0">
                    <h2 id="judul-trx-terbaru" className="font-serif text-lg font-semibold leading-tight">Aktivitas Terbaru <span className="text-gold-light">(Real-time)</span></h2>
                    <p className="db-analytics-matched-subtitle text-xs text-muted-foreground">{isReceptionistActivity && !isFinanceViewer ? "Pantau transaksi dan pengeluaran Anda" : "Pantau transaksi dan pengeluaran operasional"}</p>
                  </div>
                </div>
              </div>
              {canReadDashboardExpenses && financeExpenses.error && <p role="alert" className="mx-4 text-xs text-bahaya-foreground">Pengeluaran belum dapat dimuat.</p>}
              {transaksiTerbaru.length > 0 && (
                <div className="db-mobile-scroll-nav mx-4" role="group" aria-label="Navigasi horizontal tabel Aktivitas Terbaru">
                  <span>Geser tabel untuk melihat kolom lainnya</span>
                  <div className="db-mobile-scroll-nav-buttons">
                    <Button type="button" variant="outline" size="icon" aria-label="Geser Aktivitas Terbaru ke kiri" onClick={() => geserTabel('aktivitas', -1)}><ChevronLeft className="size-4" /></Button>
                    <Button type="button" variant="outline" size="icon" aria-label="Geser Aktivitas Terbaru ke kanan" onClick={() => geserTabel('aktivitas', 1)}><ChevronRight className="size-4" /></Button>
                  </div>
                </div>
              )}
              {activityReadState !== "ready" || transaksiTerbaru.length === 0 ? (
                <div className="db-activity-empty mx-4 mb-4 flex min-w-0 flex-1 items-center justify-center rounded-xl border border-dashed border-gold/25 bg-navy-deep/50 px-4 py-8 text-center">
                  <div>
                    <Receipt className="mx-auto size-8 text-gold/60" strokeWidth={1.4} />
                    <p role={activityReadState === "error" ? "alert" : "status"} className="mt-3 text-sm text-muted-foreground">{activityReadState === "error" ? "Aktivitas belum dapat dimuat." : activityReadState === "loading" ? "Memuat aktivitas…" : "Belum ada aktivitas tercatat."}</p>
                  </div>
                </div>
              ) : (
                <div ref={activityTableScroll} className="db-activity-table mx-4 mb-4 min-h-0 min-w-0 flex-1 flex flex-col overflow-x-auto overflow-y-hidden rounded-lg tabel-krem shadow-lg" role="region" tabIndex={0} aria-label="Daftar aktivitas terbaru, dapat digeser kiri dan kanan">
  <div className="db-activity-table-inner flex min-h-0 w-full flex-1 flex-col">
    <div className="db-activity-table-head shrink-0 overflow-hidden" aria-hidden="true">
      <table className="db-activity-grid w-full min-w-0 table-fixed text-center text-xs font-semibold pemisah-kolom [&_th]:text-center [&_td]:text-center">
        <colgroup><col /><col /><col /><col /><col /></colgroup>
        <thead>
                      <tr>
                        <th scope="col">Waktu</th>
                        <th scope="col">Detail Transaksi</th>
                        <th scope="col">ID Transaksi</th>
                        <th scope="col">Metode</th>
                        <th scope="col">Nominal</th>
                      </tr>
                    </thead>
      </table>
    </div>
    <div className="db-activity-table-scroll min-h-0 flex-1 overflow-y-auto" role="region" tabIndex={0} aria-label="Daftar aktivitas terbaru yang dapat digulir">
      <table className="db-activity-grid w-full min-w-0 table-fixed text-center text-xs font-semibold pemisah-kolom [&_th]:text-center [&_td]:text-center">
        <colgroup><col /><col /><col /><col /><col /></colgroup>
        <thead className="sr-only">
                      <tr>
                        <th scope="col">Waktu</th>
                        <th scope="col">Detail Transaksi</th>
                        <th scope="col">ID Transaksi</th>
                        <th scope="col">Metode</th>
                        <th scope="col">Nominal</th>
                      </tr>
                    </thead>
<tbody>
                      {transaksiTerbaru.map((t) => {
                        const metodeDitampilkan = t.metode.map((metode) => {
                          const kode = metode.toLowerCase();
                          return kode === "qris" ? "QRIS" : kode === "transfer" ? "TRANSFER" : "CASH";
                        }).join(" · ");
                        const bisaBukaDetail = Boolean(t.trxId || t.expenseId);
                        const bukaDetail = () => {
                          if (t.trxId) setDetailTransactionId(t.trxId);
                          else if (t.expenseId) setDetailExpenseId(t.expenseId);
                        };
                        const catatanAktivitas = [t.catatan, t.operator && ("Oleh " + t.operator)].filter(Boolean).join(" - ");
                        return (
                          <tr
                            key={t.id}
                            className={"db-activity-row " + (bisaBukaDetail ? "db-activity-row-action" : "")}
                            tabIndex={bisaBukaDetail ? 0 : undefined}
                            title={bisaBukaDetail ? ("Lihat detail " + (t.jenis === "masuk" ? "transaksi" : "pengeluaran")) : undefined}
                            onClick={bisaBukaDetail ? bukaDetail : undefined}
                            onKeyDown={bisaBukaDetail ? (event) => {
                              if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                                event.preventDefault();
                                bukaDetail();
                              }
                            } : undefined}
                          >
                            <td className="tabular-nums">
                              <time dateTime={t.waktu} title={tanggalWaktuKamarWib(t.waktu)} className="db-activity-time">
                                <span>{jamWib(t.waktu)}</span>
                                <span className="db-activity-time-date">{tanggalRingkasKamarWib(t.waktu)}</span>
                              </time>
                            </td>
                            <td className="db-activity-identity">
                              <p className="db-activity-name" title={[t.judul, t.detailAkhiran].filter(Boolean).join(" · ")}>
                                {t.judul}{t.detailAkhiran && <span className="db-activity-detail-suffix"> · {t.detailAkhiran}</span>}
                              </p>
                              <p className="db-activity-subdetail" title={[t.sub, t.lokasi].filter(Boolean).join(" · ")}>
                                {t.sub}{t.lokasi && (
                                  <span> · {t.lokasi.split(" | ").map((bagian, index) => (
                                    <span key={`${index}-${bagian}`}>
                                      {index > 0 && <span className="db-activity-location-divider"> | </span>}
                                      {bagian}
                                    </span>
                                  ))}</span>
                                )}
                              </p>
                              {t.jenis === "keluar" && catatanAktivitas && (
                                <span className="sr-only">{catatanAktivitas}</span>
                              )}
                            </td>
                            <td className="db-activity-reference">
                              {t.nomor !== "—" && bisaBukaDetail ? (
                                <Button
                                  type="button"
                                  variant="link"
                                  className="db-room-trx-link db-activity-number h-auto max-w-full whitespace-nowrap rounded-full px-1.5 py-0.5 font-bold leading-snug"
                                  aria-label={"Lihat detail " + (t.jenis === "masuk" ? "transaksi " : "pengeluaran ") + t.nomor}
                                  onClick={(event) => { event.stopPropagation(); bukaDetail(); }}
                                >{t.nomor}</Button>
                              ) : (
                                <span className="db-room-trx-link db-activity-number inline-flex rounded-full px-1.5 py-0.5 leading-snug">{t.nomor}</span>
                              )}
                            </td>
                            <td>
                              <span className="db-activity-payment-method" title={metodeDitampilkan}>{metodeDitampilkan}</span>
                            </td>
                            <td>
                              <span className={"db-activity-amount tabular-nums " + (t.jenis === "masuk" ? "db-activity-income" : "db-activity-expense")}>
                                {t.jenis === "masuk" ? "+" : "–"}{rupiah(t.nominal)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
    </div>
  </div>
</div>
              )}
            </section>
          </div>


                    {/* Tiga modul analitik berjajar */}
          <div className="db-analytic-grid mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
            <section className="panel-mewah db-analytic-panel flex min-w-0 flex-col p-4" aria-labelledby="judul-komposisi">
              <JudulModul id="judul-komposisi" ikon={CircleDollarSign} judul="Pendapatan Hari Ini" sub="Komposisi berdasarkan metode pembayaran" aksi={peran === "owner" ? <Link to="/keuangan" search={{ view: 'Ringkasan' }} className="shrink-0 text-xs font-semibold text-gold hover:text-gold-light">Buka Keuangan ›</Link> : undefined} />
              <Donat data={komposisi} totalPemasukan={totalPemasukanHariIni} incomeUnavailable={payments.loading || Boolean(payments.error)} expense={canReadDashboardExpenses ? { label: isFinanceViewer ? "Pengeluaran hari ini" : "Pengeluaran Anda hari ini", amount: totalPengeluaranHariIni, error: Boolean(financeExpenses.error), onRetry: () => void financeExpenses.refresh() } : undefined} />
            </section>

            <section className="panel-mewah db-analytic-panel flex min-w-0 flex-col p-4" aria-labelledby="judul-grafik">
              <JudulModul id="judul-grafik" ikon={BarChart3} judul="Grafik Pendapatan" sub={`Perbandingan pendapatan ${modeGrafik === "harian" ? "per hari" : modeGrafik === "mingguan" ? "per minggu" : "per bulan"}`} aksi={peran === "owner" ? <Link to="/laporan" search={{ bagian: "pendapatan" } as never} className="shrink-0 text-xs font-semibold text-gold hover:text-gold-light">Lihat Detail ›</Link> : undefined} />
              <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl border border-gold/20 bg-navy-deep/70 p-1 text-xs font-semibold" role="tablist">
                {(["harian", "mingguan", "bulanan"] as ModeGrafik[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={modeGrafik === m}
                    onClick={() => setModeGrafik(m)}
                    className={`rounded-lg px-3 py-1.5 capitalize transition ${modeGrafik === m ? "emas-isi" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              {payments.loading || payments.error ? <div role={payments.error ? "alert" : "status"} className="mt-3 flex flex-1 items-center justify-center text-sm text-muted-foreground">{payments.error ? "Pendapatan belum dapat dimuat." : "Memuat pendapatan…"}</div> : <Grafik data={dataGrafik} ticks={skalaAdaptif(skalaGrafik[modeGrafik], Math.max(0, ...dataGrafik.map((d) => d.nilai)))} />}
            </section>

            <TargetOmzet
              realisasi={realisasiDitampilkan}
              standard={targetDitampilkan.standard}
              bonus={targetDitampilkan.bonus}
              targetLegacy={peran === 'owner' && !sharedTurnover.data?.configured && targetLegacy}
              canEdit={peran === 'owner'}
              onUbah={async (nilai) => {
                try {
                  await saveSharedTurnover(nilai);
                  setTarget(nilai);
                  setTargetLegacy(false);
                  try { window.localStorage.setItem(KUNCI_TARGET_TAHAPAN, JSON.stringify(nilai)); } catch { /* Cloud is authoritative */ }
                  void targetClient.invalidateQueries({ queryKey: ['dashboard-shared-turnover'] });
                  return true;
                } catch {
                  return false;
                }
              }}
            />
          </div>

        </div>
      </div>

      {overtimeNoticeTrigger && overtimePerluTindakan.length > 0 && (
        <PopupPerluTindakan
          rooms={overtimePerluTindakan.map(({ room, transaksi }) => ({
            roomNumber: room?.room_number ?? "—",
            transactionNumber: transaksi.transaction_number,
          }))}
          trigger={overtimeNoticeTrigger}
          onClose={() => setOvertimeNoticeTrigger(null)}
        />
      )}
      {/* Booking Check-in and its DP settlement stay on the Dashboard.
          Fresh RLS reads stop stale completed transactions from being charged. */}
      {bookingCheckInId && (
        <DashboardBookingCheckIn
          key={bookingCheckInId}
          transactionId={bookingCheckInId}
          onClose={() => { setBookingCheckInId(null); void refreshSemua(); }}
          onUpdated={() => { void refreshSemua(); }}
          onSuccess={(id, number) => {
            setBookingCheckInId(null);
            void bookingCheckInConfirmation.captureCheckInSuccess({ transactionId: id, transactionNumber: number });
            void refreshSemua();
          }}
        />
      )}
      {stayActionItem && stayActionItem.status === "check_in" && (
        <StayActionsDialog key={stayActionItem.id} stay={stayActionItem}
          guestName={guests.rows.find(g=>g.id===stayActionItem.guest_id)?.full_name ?? "Tamu"}
          roomName={String(kamar.find(r=>r.id===stayActionItem.room_id)?.room_number ?? "—")}
          rooms={kamar.map(r=>({...r,room_number:String(r.room_number)}))}
          roomTypes={roomTypes.rows} packages={packages.rows}
          sessionId={checkoutSessionId} sessionLoading={checkoutSessionLoading} sessionError={checkoutSessionError || ''}
          onClose={()=>setStayActionId(null)} onSaved={refreshSemua}
          onLegacyExtend={()=>{setStayActionId(null);void checkOut(stayActionItem.id);}}
          onDetail={()=>{setStayActionId(null);setDetailTransactionId(stayActionItem.id);}}
        />
      )}
      {stayActionItem && stayActionItem.status === "booking" && (
        <BookingRevisionDialog key={stayActionItem.id} booking={stayActionItem}
          guestName={guests.rows.find(g=>g.id===stayActionItem.guest_id)?.full_name ?? "Tamu"}
          rooms={rooms.rows} roomTypes={roomTypes.rows} packages={packages.rows}
          now={sekarang} canOwnerOverride={canOwnerCheckout}
          onClose={()=>setStayActionId(null)}
          onSaved={()=>{setStayActionId(null);setDashboardMessage("Booking berhasil diubah. Pembayaran sebelumnya tetap tercatat.");void refreshSemua().catch(()=>setDashboardMessage("Booking berhasil diubah. Muat ulang Dashboard untuk melihat pembaruan."));}}
          extraAction={<TambahTamuAction transactionId={stayActionItem.id} transactionNumber={stayActionItem.transaction_number}
            guestCount={stayActionItem.guest_count} status={stayActionItem.status} archived={Boolean(stayActionItem.demo_archived_at)}
            onSuccess={refreshSemua}/>}
        />
      )}
      <DialogCheckInBerhasil hook={bookingCheckInConfirmation} />
      {checkoutPending && !checkoutSuccess && !checkoutTimeMode && !checkoutTimeResult && (
        <KonfirmasiCheckout
          checkout={checkoutPending}
          processing={checkingOutId === checkoutPending.id}
          error={checkoutError}
          nowMs={sekarang}
          overtimeResolved={checkoutOvertimeApprovedId === checkoutPending.id}
          onClose={() => { if (!checkingOutId) { setCheckoutPending(null); setCheckoutError(""); setCheckoutOvertimeApprovedId(null); } }}
          onOvertime={() => { setCheckoutError(''); setCheckoutTimeMode('overtime'); }}
          onExtend={() => { setCheckoutError(''); setCheckoutTimeMode('extend'); }}
          onConfirm={() => void checkOut(checkoutPending.id, true)}
          ownerPinConfigured={ownerCheckoutPin.data === true}
          onOwnerConfirm={canOwnerCheckout && ownerCheckoutPin.isSuccess ? (pin, reason) => checkOut(checkoutPending.id, true, { pin, reason }) : undefined}
        />
      )}
      {checkoutPending && checkoutTimeMode && !checkoutTimeResult && !checkoutSuccess && (
        <CheckoutTimeResolution
          key={checkoutPending.id + checkoutTimeMode}
          transactionId={checkoutPending.id}
          transactionNumber={checkoutPending.number}
          guestName={checkoutPending.guestName}
          endsAt={checkoutPending.endsAt}
          mode={checkoutTimeMode}
          packages={packages.rows}
          sessionId={checkoutSessionId}
          sessionLoading={checkoutSessionLoading}
          sessionError={checkoutSessionError}
          onClose={() => setCheckoutTimeMode(null)}
          onSuccess={(result) => {
            // A committed financial action is successful even if refreshing
            // follows later. Do not rerun this action to reach Checkout.
            setCheckoutTimeMode(null);
            setCheckoutTimeResult({ checkout: checkoutPending, result });
            if (result.kind === 'overtime') setCheckoutOvertimeApprovedId(checkoutPending.id);
            void Promise.allSettled([transactions.refresh(), payments.refresh(), rooms.refresh()]);
          }}
        />
      )}
      {checkoutTimeResult && !checkoutSuccess && (
        <PopupBerhasil
          title={checkoutTimeResult.result.kind === 'overtime' ? 'Overtime Berhasil!' : 'Extend Berhasil!'}
          subtitle={checkoutTimeResult.result.kind === 'overtime'
            ? 'Biaya Overtime telah dicatat. Lanjutkan Check-out tamu.'
            : 'Paket tambahan tercatat dan batas Check-out telah diperbarui.'}
          number={checkoutTimeResult.checkout.number}
          onClose={() => {
            const kind = checkoutTimeResult.result.kind;
            setCheckoutTimeResult(null);
            if (kind === 'extend') {
              setCheckoutPending(null);
              setCheckoutOvertimeApprovedId(null);
            }
          }}>
          <div className="cib-total"><span>Biaya Tindakan</span><strong>{rupiah(checkoutTimeResult.result.charge)}</strong></div>
          <p className="cib-reminder">
            {checkoutTimeResult.result.kind === 'extend'
              ? 'Batas baru: ' + tanggalWaktuKamarWib(checkoutTimeResult.result.newDeadline)
              : 'Check-out hanya bisa dilanjutkan selama waktu Overtime yang telah dibayar.'}
          </p>
          {checkoutTimeResult.result.receiptWarning && <p className="co-error" role="alert">
            Pembayaran berhasil. Penerbitan struk belum selesai: {checkoutTimeResult.result.receiptWarning}.
            Jangan mengulang pembayaran.
          </p>}
          <StayTimeProofActions
            transactionId={checkoutTimeResult.checkout.id}
            transactionNumber={checkoutTimeResult.checkout.number}
            result={checkoutTimeResult.result}
            doneText={checkoutTimeResult.result.kind === 'overtime' ? 'Lanjut Check-out' : 'Selesai'}
            onDone={() => {
              const kind = checkoutTimeResult.result.kind;
              setCheckoutTimeResult(null);
              if (kind === 'extend') { setCheckoutPending(null); setCheckoutOvertimeApprovedId(null); }
            }}
          />
        </PopupBerhasil>
      )}
      {checkoutSuccess && (
        <CheckoutBerhasil
          checkout={checkoutSuccess.checkout}
          checkedOutAt={checkoutSuccess.checkedOutAt}
          onClose={() => setCheckoutSuccess(null)}
        />
      )}
      {modal === "order" && bolehAksiTransaksi && canChangeFnbStock(peran,posisiKode,training.is_training) && <FnbOrders onClose={() => setModal(null)} onOrderChanged={() => { void targetClient.invalidateQueries({queryKey:["dashboard-fnb-summary"]}); }} />}
      {modal === "check_in" && <FormulirPemesanan mode="check_in" onClose={() => setModal(null)} onSaved={refreshSemua} />}
      {canQuote && dashboardKpiEnabled && <Dialog open={roomSlotType !== null} onOpenChange={open => {if(!open)setRoomSlotType(null);}}>
        <DialogContent hideCloseButton className="db-kpi-popup max-w-md">
          <DialogHeader><DialogTitle>Kamar Tersedia · {roomSlotType}</DialogTitle>
            <DialogDescription>Perkiraan slot mulai sekarang berdasarkan jadwal Booking aktif.</DialogDescription></DialogHeader>
          {selectedSlots === undefined ? <p role="status">Memverifikasi jadwal kamar…</p> : !selectedSlots.length ? <p>Tidak ada kamar siap disewa saat ini.</p> :
            <div className="db-kpi-popup-scroll"><table><thead><tr><th>No. Kamar</th>{roomSlotType === "Superior" && <th>Tipe kamar</th>}<th>Slot kosong sampai</th></tr></thead>
              <tbody>{selectedSlots.map(slot => <tr key={slot.id}><td>{slot.roomNumber}</td>{roomSlotType === "Superior" && <td>{slot.roomType}</td>}
                <td>{slot.nextAt === null ? 'Belum ada Booking berikutnya' : tanggalWaktuKamarWib(new Date(slot.nextAt).toISOString())}</td></tr>)}</tbody>
            </table></div>}
          <DialogFooter><Button onClick={()=>setRoomSlotType(null)}>Tutup</Button></DialogFooter>
        </DialogContent>
      </Dialog>}
      {canQuote && dashboardKpiEnabled && <Dialog open={guestVisitKind !== null} onOpenChange={open=>{if(!open)setGuestVisitKind(null);}}>
        <DialogContent hideCloseButton className="db-kpi-popup db-guest-kpi-popup max-w-3xl">
          <DialogHeader><DialogTitle>{guestVisitKind === 'new' ? 'Tamu Baru' : 'Tamu Lama'} · Hari Ini</DialogTitle>
            <DialogDescription>Check-in aktual tanggal {hariAktivitas.key} (WIB).</DialogDescription></DialogHeader>
          {!jenisTamu ? <p role="status">Data kunjungan belum terverifikasi.</p> : !selectedGuestVisits.length ? <p>Belum ada kunjungan.</p> :
            guestPopupProfiles.isPending ? <p role="status">Memuat data tamu…</p> : guestPopupProfiles.isError ? <p role="alert">Data tamu belum dapat dimuat.</p> :
            <div className="db-kpi-popup-scroll"><table><thead><tr><th>No.</th><th>Check-in</th><th>Nama</th><th>No. HP</th><th>No. Kamar</th><th>Check-out</th></tr></thead>
              <tbody>{selectedGuestVisits.map((visit,index)=>{
                const guest=guestPopupProfiles.data?.find(row=>row.id===visit.guest_id);
                const room=kamar.find(row=>row.id===visit.room_id);
                const checkout=visit.checked_out_at ?? visit.ends_at;
                return <tr key={visit.id}><td>{index+1}</td><td>{visit.started_at ? tanggalWaktuKamarWib(visit.started_at) : '—'}</td>
                  <td>{guest?.full_name ?? '—'}</td><td>{guest?.phone ?? '—'}</td><td>{room?.room_number ?? '—'}</td>
                  <td>{checkout ? tanggalWaktuKamarWib(checkout) : '—'}{!visit.checked_out_at && checkout && <small>Jadwal</small>}</td></tr>;
              })}</tbody></table></div>}
          <DialogFooter><Button onClick={()=>setGuestVisitKind(null)}>Tutup</Button></DialogFooter>
        </DialogContent>
      </Dialog>}
      {canQuote && modal === "offer" && <FormulirPemesanan mode="offer" onClose={() => setModal(null)} onSaved={refreshSemua}
        onOfferSaved={offer => {
          setModal(null);
          if (offer.status === "DRAFT" || offer.status === "SENT") setSelectedOffer(offer.id);
        }} />}
      {canQuote && convertOffer && <FormulirPemesanan key={convertOffer.id} mode="booking" offer={convertOffer}
        onClose={() => setConvertOffer(null)} onSaved={refreshSemua} />}
      {modal === "pengeluaran" && (
        <FormulirPengeluaran
          sessionId={checkoutSessionId}
          namaSesi={employees.rows.find((emp) => emp.user_id === checkoutActiveSession?.opened_by)?.name ?? ""}
          isTraining={isCheckoutTraining}
          onClose={() => setModal(null)}
          onSaved={async () => { await Promise.all([financeExpenses.refresh(), refreshSemua()]); }}
        />
      )}

      {detailTransactionId && (
        <DetailTransaksi
          transactionId={detailTransactionId}
          mode={posisiKode === "housekeeping" ? "housekeeping" : "full"}
          onClose={() => setDetailTransactionId(null)}
        />
      )}

      {canReadDashboardExpenses && detailExpenseId && (() => {
        const pengeluaran = pengeluaranRows.find((e) => e.id === detailExpenseId);
        if (!pengeluaran) return null;
        return (
          <RincianPengeluaran
            expense={pengeluaran}
            operator={employees.rows.find((emp) => emp.user_id === pengeluaran.recorded_by)?.name ?? ""}
            onClose={() => setDetailExpenseId(null)}
          />
        );
      })()}
    </Kerangka>
  );
}

function RincianPengeluaran({ expense, operator, onClose }: {
  expense: { category: string; note: string; expense_number: string | null; amount: number; method: string; created_at: string };
  operator: string;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-navy-deep/75 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label="Detail pengeluaran" className={kelasPopupDetail}>
        <HeaderDetail title="Detail Pengeluaran" nomor={expense.expense_number ?? "Pengeluaran"} onClose={onClose} panorama />
        <div className="space-y-3 p-4 sm:p-5">
          <BagianDetail title="Informasi pengeluaran" icon={ReceiptText}><div className="grid gap-3 sm:grid-cols-2">
            <NilaiDetail label="Jenis pengeluaran" icon={Receipt}>{expense.category || "—"}</NilaiDetail>
            <NilaiDetail label="Metode pembayaran" icon={CircleDollarSign}>{expense.method}</NilaiDetail>
          </div></BagianDetail>
          <BagianDetail title="Rincian pembayaran" icon={CircleDollarSign}><div className="grid gap-3 sm:grid-cols-2">
            <NilaiDetail label="Nominal pengeluaran" icon={ReceiptText}>{rupiah(Number(expense.amount))}</NilaiDetail>
            <NilaiDetail label="Total kas keluar" icon={ArrowUpRight} tone="keluar">− {rupiah(Number(expense.amount))}</NilaiDetail>
          </div></BagianDetail>
          <BagianDetail title="Audit & waktu" icon={Clock3}><div className="grid gap-3 sm:grid-cols-2">
            <NilaiDetail label="Operator" icon={FileText}>{operator || "—"}</NilaiDetail>
            <NilaiDetail label="Waktu pengeluaran" icon={CalendarDays}>{tanggalWib(expense.created_at)} · {jamWib(expense.created_at)}</NilaiDetail>
          </div></BagianDetail>
          <BagianDetail title="Keperluan / catatan" icon={FileText}><p className="whitespace-pre-wrap break-words rounded-lg border border-gold/15 bg-background/60 p-3 leading-relaxed">{expense.note || "—"}</p></BagianDetail>
        </div>
      </div>
    </div>
  );
}

type Kpi = {
  label: string;
  nilai: string;
  catatan: string;
  ikon: LucideIcon;
  varian: "emas" | "hijau" | "merah" | "amber";
  cincin?: number;
};

const warnaVarian: Record<Kpi["varian"], string> = {
  emas: "text-gold-light",
  hijau: "text-siap-foreground",
  merah: "text-bahaya-foreground",
  amber: "text-perlu-foreground",
};

function OccupancyRing({ percentage, label = "kamar terisi" }: { percentage: number; label?: string }) {
  const circumference = 2 * Math.PI * 25;
  const isTarget = label === "target transaksi";
  const color = isTarget ? transactionProgressColor(percentage) : percentage >= 80 ? "#ef5559" : percentage >= 40 ? "#40a8f5" : "#35c77b";
  const emptyTarget = isTarget && percentage === 0;
  return <div className="db-occupancy-ring relative shrink-0" aria-label={`${percentage}% ${label}`}>
    <svg viewBox="0 0 60 60" className="size-full -rotate-90" aria-hidden="true">
      <circle cx="30" cy="30" r="25" fill="oklch(0.16 0.006 80)" stroke={emptyTarget ? color : "var(--secondary)"} strokeOpacity={emptyTarget ? 0.45 : undefined} strokeWidth="5" />
      {percentage > 0 && <circle cx="30" cy="30" r="25" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${Math.min(100,percentage) / 100 * circumference} ${circumference}`} />}
    </svg>
    <span className="db-occupancy-value absolute inset-0 grid place-items-center font-bold tabular-nums text-foreground" style={emptyTarget ? { color } : undefined}>{percentage}%</span>
  </div>;
}

function KartuKpi({ item }: { item: Kpi }) {
  const Ikon = item.ikon;
  const r = 25;
  const keliling = 2 * Math.PI * r;
  // Tingkat keterisian: hijau -> biru -> merah ketika kapasitas mendekati penuh.
  const warnaOkupansi = item.cincin === undefined ? "var(--gold)"
    : item.cincin >= 80 ? "#ef5559"
    : item.cincin >= 40 ? "#40a8f5"
    : "#35c77b";
  return (
    <article className="panel-mewah group relative flex min-w-0 flex-row items-center gap-2.5 overflow-hidden px-3.5 py-4 transition hover:-translate-y-0.5 hover:border-gold/50">
      <span className="pointer-events-none absolute -right-8 -top-10 size-28 rounded-full bg-gold/[0.07] blur-2xl" aria-hidden="true" />
      {item.cincin === undefined && (
        <span className={`grid size-12 shrink-0 place-items-center rounded-xl border border-gold/25 bg-gold/10 ${item.varian === "emas" ? "text-gold" : warnaVarian[item.varian]}`}>
          <Ikon className="size-6 sm:size-7" strokeWidth={1.5} aria-hidden="true" />
        </span>
      )}
      {item.cincin !== undefined && (
        <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-gold/25 bg-gold/10 text-gold"><Ikon className="size-6 sm:size-7" strokeWidth={1.5} aria-hidden="true" /></span>
      )}
      <div className="min-w-0 flex-1">
        <h2 className="text-[0.8rem] leading-tight text-foreground/85">{item.label}</h2>
        <p className="mt-1.5 truncate text-[1.6rem] font-bold leading-none tabular-nums text-foreground">{item.nilai}</p>
        <p className={`mt-1.5 line-clamp-2 text-[11px] leading-snug ${warnaVarian[item.varian]}`}>{item.catatan}</p>
      </div>
      {item.cincin !== undefined && (
        <div className="db-occupancy-ring relative shrink-0" aria-label={`${item.cincin}% kamar terisi`}>
          <svg viewBox="0 0 60 60" className="size-full -rotate-90 drop-shadow-[0_0_10px_oklch(0.76_0.115_82/0.35)]">
            <circle cx="30" cy="30" r={r} fill="oklch(0.16 0.006 80)" stroke="var(--secondary)" strokeWidth="5" />
            {item.cincin > 0 && (
              <circle cx="30" cy="30" r={r} fill="none" stroke={warnaOkupansi} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(item.cincin / 100) * keliling} ${keliling}`} />
            )}
          </svg>
          <span className="db-occupancy-value absolute inset-0 grid place-items-center font-bold tabular-nums text-foreground">{item.cincin}%</span>
        </div>
      )}
    </article>
  );
}

function JudulModul({ id, ikon: Ikon, judul, sub, aksi }: { id: string; ikon: LucideIcon; judul: string; sub?: string; aksi?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="ikon-bulat size-9 shrink-0 text-gold"><Ikon className="size-4" strokeWidth={1.6} /></span>
        <div className="min-w-0">
          <h2 id={id} className="font-serif text-lg font-semibold leading-tight">{judul}</h2>
          {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        </div>
      </div>
      {aksi}
    </div>
  );
}

function TombolAksi({ ikon: Ikon, judul, utama, rapat, onClick }: { ikon: LucideIcon; judul: string; utama?: boolean; rapat?: boolean; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      type="button"
      onClick={onClick}
      className={`db-quick-action flex h-auto min-h-[70px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border px-1.5 py-2.5 text-center text-[11px] font-bold leading-tight tracking-[0.01em] transition hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-12 sm:flex-row sm:justify-center sm:gap-2 sm:rounded-lg sm:py-2.5 sm:text-left sm:text-xs ${rapat ? "sm:px-2" : "sm:px-3"} ${utama ? "emas-isi border-transparent" : "border-gold/30 bg-navy-deep/70 text-foreground hover:border-gold/70 hover:text-gold-light"}`}
    >
      <Ikon className={`size-5 shrink-0 sm:size-[18px] ${utama ? "" : "text-gold"}`} strokeWidth={1.8} />
      <span className="min-w-0 whitespace-nowrap text-center sm:text-left">{judul}</span>
    </Button>
  );
}

function IkonAksi({ label, disabled, kelas = "text-gold-light", onClick, children }: { label: string; disabled?: boolean; kelas?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <span title={label} className="inline-flex shrink-0">
    <Button
      variant="ghost"
      size="icon"
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid size-7 shrink-0 place-items-center rounded-lg border border-current/40 bg-[var(--pil-tombol,var(--secondary))] [&_svg]:size-4 transition hover:border-current focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-30 disabled:grayscale ${kelas}`}
    >
      {children}
    </Button>
    </span>
  );
}


function Grafik({ data, ticks }: { data: { label: string; nilai: number }[]; ticks: number[] }) {
  return (
    <div className="db-income-chart mt-4 grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] gap-3">
      <div className="db-income-y-axis relative w-8 text-right text-[11px] text-muted-foreground">
        {ticks.map((t, i) => (
          <span key={t} className="absolute right-0" style={{ bottom: `calc(${(i / (ticks.length - 1)) * 100}% - 0.5rem)` }}>
            {labelJuta(t)}
          </span>
        ))}
      </div>
      <div className="db-income-plot min-w-0">
        <div className="db-income-bars relative flex items-end gap-2 sm:gap-3">
          {ticks.map((t, i) => (
            <span key={t} className="absolute inset-x-0 border-t border-dashed border-gold/15" style={{ bottom: `${(i / (ticks.length - 1)) * 100}%` }} aria-hidden="true" />
          ))}
          {data.map((d) => (
            <div key={d.label} className="relative flex h-full flex-1 items-end justify-center" title={`${d.label}: ${rupiah(d.nilai)}`}>
              <span
                className="w-full max-w-9 rounded-t-md bg-gradient-to-t from-gold-dark via-gold to-gold-light shadow-[0_0_16px_-4px_var(--gold)] transition-all duration-500"
                style={{ height: `${Math.max(d.nilai > 0 ? 2 : 0, posisiSkala(d.nilai, ticks) * 100)}%` }}
              />
              <span className="sr-only">{d.label}: {rupiah(d.nilai)}</span>
            </div>
          ))}
        </div>
        <div className="mt-2 flex gap-2 text-center text-[11px] text-muted-foreground sm:gap-3">
          {data.map((d) => <span key={d.label} className="flex-1 capitalize">{d.label}</span>)}
        </div>
      </div>
    </div>
  );
}

function TargetOmzet({ realisasi, standard, bonus, targetLegacy, canEdit, onUbah }: {
  realisasi: number | null;
  standard: number;
  bonus: number;
  targetLegacy: boolean;
  canEdit: boolean;
  onUbah: (target: TargetOmzetTahapan) => Promise<boolean>;
}) {
  const [ubah, setUbah] = useState(false);
  const [isianStandard, setIsianStandard] = useState("");
  const [isianBonus, setIsianBonus] = useState("");
  const [pesan, setPesan] = useState("");
  const [saving, setSaving] = useState(false);
  const zona = realisasi === null ? 'belum_diatur' : zonaTargetOmzet(realisasi, standard, bonus);
  const progres = realisasi === null ? 0 : progresOmzetBonus(realisasi, standard, bonus);
  const warna = zona === "merah" ? "#e76065"
    : zona === "hijau" ? "#41bd87"
    : zona === "biru" ? "#54aaf5" : "var(--gold)";
  const labelStatus = zona === "merah" ? "Belum mencapai Standard"
    : zona === "hijau" ? "Standard Operasional tercapai"
    : zona === "biru" ? "Target Bonus tercapai"
    : "Atur kedua batas target";
  const r = 58;
  const keliling = 2 * Math.PI * r;
  const isi = progres / 100 * keliling;

  function bukaPengaturan() {
    setIsianStandard(standard > 0 ? String(standard) : "");
    setIsianBonus(bonus > 0 ? String(bonus) : "");
    setPesan("");
    setUbah(true);
  }

  async function simpan(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nilaiStandard = Number(isianStandard);
    const nilaiBonus = Number(isianBonus);
    const validasi = validasiTargetOmzet(nilaiStandard, nilaiBonus);
    if (validasi) {
      setPesan(validasi);
      return;
    }
    setSaving(true);
    try {
      if (!await onUbah({ standard: nilaiStandard, bonus: nilaiBonus })) {
        setPesan('Target gagal tersimpan ke server. Nilai lama tetap dipakai.');
        return;
      }
      setPesan("");
      setUbah(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel-mewah db-analytic-panel flex min-w-0 flex-col p-4" aria-labelledby="judul-target">
      <JudulModul
        id="judul-target"
        ikon={Target}
        judul="Target Omzet"
        sub="Realisasi omzet bulan ini"
        aksi={canEdit ? (
          <button type="button" onClick={bukaPengaturan}
            className="shrink-0 rounded-lg border border-gold/30 px-3 py-1.5 text-xs font-semibold text-gold hover:border-gold/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold">
            Atur target
          </button>
        ) : undefined}
      />
      <div className="db-analytic-content mt-4 flex min-w-0 flex-1 flex-row items-center gap-4">
        <div className="db-analytic-ring relative shrink-0">
          <svg viewBox="0 0 140 140" className="size-full -rotate-90 drop-shadow-[0_0_14px_oklch(0.76_0.115_82/0.3)]" aria-hidden="true">
            <circle cx="70" cy="70" r={r} fill="none" stroke="var(--secondary)" strokeWidth="11" />
            {isi > 0 && <circle cx="70" cy="70" r={r} fill="none" stroke={warna} strokeWidth="11"
              strokeLinecap="round" strokeDasharray={String(isi) + " " + String(keliling)} className="transition-all duration-700" />}
          </svg>
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <p className="text-2xl font-bold tabular-nums" style={{ color: warna }}>
                {zona === "belum_diatur" ? "—" : Math.round(progres) + "%"}
              </p>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {zona === "belum_diatur" ? "target belum diatur" : "dari target bonus"}
              </p>
            </div>
          </div>
        </div>
        <dl className="w-full min-w-0 space-y-3 text-sm">
          <div className="flex min-w-0 items-start gap-2">
            <BarChart3 className="mt-0.5 size-4 shrink-0 text-gold" />
            <div className="min-w-0"><dt className="text-xs text-muted-foreground">Realisasi</dt>
              <dd className="break-words font-semibold tabular-nums text-gold-light">{realisasi === null ? 'Belum tersedia' : rupiah(realisasi)}</dd></div>
          </div>
          <div className="flex min-w-0 items-start gap-2">
            <Flag className="mt-0.5 size-4 shrink-0 text-gold" />
            <div className="min-w-0"><dt className="text-xs text-muted-foreground">Standard Operasional</dt>
              <dd className="break-words font-semibold tabular-nums">{standard > 0 ? rupiah(standard) : "Belum diatur"}</dd></div>
          </div>
          <div className="flex min-w-0 items-start gap-2">
            <Target className="mt-0.5 size-4 shrink-0 text-gold" />
            <div className="min-w-0"><dt className="text-xs text-muted-foreground">{targetLegacy ? "Target lama (perlu ditinjau)" : "Target Bonus"}</dt>
              <dd className="break-words font-semibold tabular-nums">{bonus > 0 ? rupiah(bonus) : "Belum diatur"}</dd></div>
          </div>
          <div className="flex min-w-0 items-start gap-2">
            <span aria-hidden="true" className="mt-1 size-3 shrink-0 rounded-full" style={{ backgroundColor: warna }} />
            <div className="min-w-0"><dt className="text-xs text-muted-foreground">Status pencapaian</dt>
              <dd className="font-semibold leading-snug" style={{ color: warna }}>{labelStatus}</dd></div>
          </div>
        </dl>
      </div>

      <Dialog open={canEdit && ubah} onOpenChange={setUbah}>
        <DialogContent hideCloseButton onInteractOutside={event => event.preventDefault()} onEscapeKeyDown={event => event.preventDefault()} className="max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[430px] gap-3 overflow-y-auto rounded-2xl border border-gold/35 bg-navy-deep p-5 text-foreground shadow-2xl sm:p-6">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl text-gold-light">Atur Target Omzet Bulanan</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
              Tiga tahap pencapaian untuk Baturaden 25 Homestay. Nilai realisasi dibaca otomatis.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={simpan} className="mt-1 space-y-3">
            <div className="rounded-xl border border-gold/20 bg-gold/5 px-4 py-3">
              <p className="text-xs font-semibold text-gold-light">01 · Realisasi</p>
              <output className="mt-1 block text-lg font-bold tabular-nums">{realisasi === null ? '—' : rupiah(realisasi)}</output>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                Otomatis dari pembayaran bulan berjalan. Tidak dapat diubah di sini.
              </p>
            </div>
            <label htmlFor="target-standard-operasional" className="block rounded-xl border border-gold/20 bg-background/35 p-3">
              <span className="block text-xs font-semibold text-gold-light">02 · Standard Operasional</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">Batas omzet minimum dalam satu bulan.</span>
              <RupiahInput id="target-standard-operasional" min="1" required
                value={isianStandard} onChange={setIsianStandard}
                placeholder="Masukkan nominal dalam Rp"
                className="mt-2 h-10 w-full rounded-lg border border-gold/20 bg-background px-3 text-sm tabular-nums text-foreground outline-none focus-visible:border-gold focus-visible:ring-2 focus-visible:ring-gold/30" />
            </label>
            <label htmlFor="target-bonus-omzet" className="block rounded-xl border border-gold/20 bg-background/35 p-3">
              <span className="block text-xs font-semibold text-gold-light">03 · Target Bonus</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">Sasaran omzet bulanan di atas standard operasional.</span>
              <RupiahInput id="target-bonus-omzet" min="1" required
                value={isianBonus} onChange={setIsianBonus}
                placeholder="Masukkan nominal dalam Rp"
                className="mt-2 h-10 w-full rounded-lg border border-gold/20 bg-background px-3 text-sm tabular-nums text-foreground outline-none focus-visible:border-gold focus-visible:ring-2 focus-visible:ring-gold/30" />
            </label>
            {targetLegacy && (
              <p className="text-xs leading-relaxed text-gold-light">
                Target lama disalin sebagai isian awal. Tinjau nilainya sebelum menyimpan kedua batas.
              </p>
            )}
            {pesan && <p role="alert" className="rounded-lg border border-bahaya/30 bg-bahaya/10 px-3 py-2 text-xs text-bahaya-foreground">{pesan}</p>}
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Indikator merah di bawah Standard, hijau mulai Standard, dan biru mulai Bonus.
              Ini hanya indikator omzet, bukan pembayaran bonus otomatis. Pengaturan bersama disimpan oleh Owner untuk semua karyawan.
            </p>
            <DialogFooter className="gap-2 sm:gap-2">
              <button type="button" disabled={saving} onClick={() => setUbah(false)}
                className="h-10 rounded-lg border border-gold/25 px-4 text-sm font-semibold text-foreground hover:border-gold/60">
                Batal
              </button>
              <button type="submit" disabled={saving} className="emas-isi h-10 rounded-lg px-5 text-sm font-bold disabled:opacity-60">
                {saving ? "Menyimpan…" : "Simpan Target"}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}

// Keep the premium dropdown mounted across Dashboard timer updates.
function PilihPengeluaran({ nilai, ubah, daftar, kosong, daftarSiap, loading, kelasInput }: {
  nilai: string;
  ubah: (v: string) => void;
  daftar: { id: string; name: string }[];
  kosong: string;
  daftarSiap: boolean;
  loading: boolean;
  kelasInput: string;
}) {
  return (
    <div className="relative mt-1">
      <PremiumSelect aria-label={kosong} required disabled={!daftarSiap || daftar.length === 0} value={nilai}
        onChange={(e) => ubah(e.target.value)} data-placeholder={!nilai}
        className={`${kelasInput} ci-operational-select appearance-none pr-10 disabled:opacity-60`}>
        <option value="" disabled hidden>{!daftarSiap ? (loading ? "Memuat…" : "Belum tersedia") : daftar.length ? kosong : "Daftar belum dibuat Owner"}</option>
        {daftar.map((o) => <option key={o.id} value={o.name}>{o.name}</option>)}
      </PremiumSelect>
    </div>
  );
}

function FormulirPengeluaran({ sessionId, namaSesi, isTraining, onClose, onSaved }: { sessionId: string; namaSesi: string; isTraining: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  // Daftar dikelola Owner (menunggu persetujuan pembaruan database). Bila belum tersedia, pakai isian teks seperti sebelumnya.
  const askConfirmation = usePremiumConfirmation();
  const opsi = useTable("finance_expense_options");
  const daftarSiap = !opsi.loading && !opsi.error;
  const daftarJenis = daftarSiap ? (opsi.rows as { id: string; kind: string; name: string; active: boolean }[]).filter((o) => o.active && o.kind === "jenis") : [];
  const daftarKeperluan = daftarSiap ? (opsi.rows as { id: string; kind: string; name: string; active: boolean }[]).filter((o) => o.active && o.kind === "keperluan") : [];
  const [kategori, setKategori] = useState("");
  const [keperluan, setKeperluan] = useState("");
  const [untukApa, setUntukApa] = useState("");
  const [nominal, setNominal] = useState("");
  const [pesan, setPesan] = useState("");
  const [simpan, setSimpan] = useState(false);
  const [nomor, setNomor] = useState<string | null>(null);
  const [hasilPengeluaran, setHasilPengeluaran] = useState<{ category: string; note: string; method: string; amount: number } | null>(null);
  const [kunci] = useState(() => crypto.randomUUID());

  async function requestExpenseClose() {
    if (simpan) return;
    const dirty = Boolean(kategori || keperluan || untukApa || nominal);
    if (!dirty || (await askConfirmation({ title: 'Perubahan Belum Disimpan', description: 'Perubahan belum disimpan. Yakin ingin menutup formulir?', cancelLabel: 'Lanjutkan Mengisi', confirmLabel: 'Ya, Keluar', danger: true })) !== null) onClose();
  }

  async function kirim(e: React.FormEvent) {
    e.preventDefault();
    if (!sessionId) { setPesan("Belum ada sesi kas terbuka. Buka sesi kas di halaman Keuangan terlebih dahulu."); return; }
    if (!kategori.trim() || !keperluan.trim() || !untukApa.trim() || !(Number(nominal) > 0)) { setPesan("Lengkapi jenis, keperluan, untuk pembayaran apa, dan nominal."); return; }
    if (untukApa.trim().length > 200) { setPesan("Keterangan pembayaran maksimal 200 huruf."); return; }
    setSimpan(true);
    setPesan("");
    const { data, error } = await rpc(isTraining ? "record_training_finance_expense" : "record_finance_expense", {
      _idempotency_key: kunci,
      _session_id: sessionId,
      _amount: Number(nominal),
      _method: "CASH",
      _category: kategori.trim(),
      _note: `${keperluan.trim()} — ${untukApa.trim()}`,
    });
    if (error) { setSimpan(false); setPesan(`Pengeluaran gagal disimpan: ${error.message}`); return; }
    const { data: baris } = typeof data === "string"
      ? await supabase.from("finance_expenses").select("expense_number,category,note,method,amount").eq("id", data).maybeSingle()
      : { data: null };
    setSimpan(false);
    setNomor(baris?.expense_number ?? "");
    setHasilPengeluaran(baris ?? null);
    await onSaved();
  }

  const kelasInput = "h-11 w-full rounded-xl border border-input bg-background px-3 text-[15px] font-semibold text-foreground outline-none focus:border-primary shadow-[inset_0_2px_4px_rgba(46,32,14,.1)]";
  const kelasKunci = `mt-1 ${kelasInput} flex items-center bg-secondary/60`;
  const kelasLabel = "ci-operational-field";
  const judulLabel = "ci-operational-label";
  const pesanBelum = "Daftar belum tersedia: pembaruan database untuk pilihan ini menunggu persetujuan Owner.";
  if (nomor !== null) return <PopupBerhasil title="Pengeluaran Berhasil!" subtitle="Pengeluaran berhasil disimpan." number={nomor} onClose={onClose}>
    <dl className="cib-details">
      <div className="cib-row"><ReceiptText /><dt>Jenis Pengeluaran</dt><span>:</span><dd>{hasilPengeluaran?.category ?? '—'}</dd></div>
      <div className="cib-row"><FileText /><dt>Keterangan</dt><span>:</span><dd>{hasilPengeluaran?.note ?? '—'}</dd></div>
      <div className="cib-row"><CreditCard /><dt>Metode Pembayaran</dt><span>:</span><dd>{hasilPengeluaran?.method ?? '—'}</dd></div>
    </dl>
    <div className="cib-total"><ReceiptText /><span>Total Kas Keluar</span><strong>{hasilPengeluaran ? rupiah(Number(hasilPengeluaran.amount)) : '—'}</strong></div>
    <div className="cib-actions cib-actions-single"><Button type="button" className="cib-digital" onClick={onClose}>Selesai</Button></div>
  </PopupBerhasil>;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/75 p-4 backdrop-blur-sm">
      <form onSubmit={kirim} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="judul-pengeluaran" className={`max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-2xl border border-gold/20 bg-background p-5 shadow-lembut ${nomor !== null ? "max-w-sm" : "checkin-reference expense-reference"}`}>
        {nomor === null ? <div className="ci-header">
          <p>OPERASIONAL / PENGELUARAN BARU</p>
          <div className="ci-header-title"><h2 id="judul-pengeluaran">EXPENSE</h2><span className="ci-header-id">ID otomatis setelah disimpan</span></div>
          
        </div> : <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="judul-pengeluaran" className="text-lg font-bold">Form Kas Keluar</h2>
          
        </div>}
        {nomor !== null ? (
          <div className="mt-4 text-center">
            <p className="font-semibold text-siap-foreground">Pengeluaran tersimpan.</p>
            {nomor && <p className="mt-2 font-mono text-sm text-primary">ID: {nomor}</p>}
            <Button type="button" onClick={onClose} className="mt-4">Selesai</Button>
          </div>
        ) : (
          <div className="ci-form">
            <div className="ci-grid">
              <section className="ci-pane expense-session"><h3><CircleDollarSign />Sesi Kas</h3><div className="ci-fields">
                <label className={kelasLabel}><span className={judulLabel}>Nama Sesi Kas Aktif</span><div className={kelasKunci} aria-readonly="true">{!sessionId ? "Belum ada sesi kas aktif" : namaSesi || "Sesi kas aktif"}</div></label>
              </div></section>
              <section className="ci-pane"><h3><ReceiptText />Rincian Pengeluaran</h3><div className="ci-fields">
                <label className={kelasLabel}><span className={judulLabel}>Jenis Pengeluaran</span><PilihPengeluaran nilai={kategori} ubah={setKategori} daftar={daftarJenis} kosong="Pilih jenis" daftarSiap={daftarSiap} loading={opsi.loading} kelasInput={kelasInput} /></label>
                <label className={kelasLabel}><span className={judulLabel}>Keperluan Siapa</span><PilihPengeluaran nilai={keperluan} ubah={setKeperluan} daftar={daftarKeperluan} kosong="Pilih keperluan" daftarSiap={daftarSiap} loading={opsi.loading} kelasInput={kelasInput} /></label>
                <label className={kelasLabel}><span className={judulLabel}>Untuk Pembayaran Apa?</span><input required maxLength={200} value={untukApa} onChange={(e) => setUntukApa(e.target.value)} className={`mt-1 ${kelasInput}`} placeholder="Keterangan pembayaran" /></label>
              </div>{!daftarSiap && !opsi.loading && <p className="ci-notice expense-notice"><Info />{pesanBelum}</p>}</section>
              <section className="ci-pane expense-payment"><h3><CreditCard />Pembayaran</h3><div className="ci-fields">
                <label className={kelasLabel}><span className={judulLabel}>Metode Pembayaran</span><div className={`${kelasKunci} font-semibold`} aria-readonly="true">CASH</div></label>
                <label className={kelasLabel}><span className={judulLabel}>Nominal Pengeluaran (Rp)</span><RupiahInput required min="1" value={nominal} onChange={setNominal} className={`mt-1 ${kelasInput}`} placeholder="Masukkan nominal pengeluaran" /></label>
              </div></section>
              <section className="ci-pane expense-summary"><h3><FileText />Ringkasan Pengeluaran</h3><div className="ci-summary"><div className="ci-total ci-expense-total"><span>Total Kas Keluar</span><span aria-readonly="true">{rupiah(Number(nominal) > 0 ? Number(nominal) : 0)}</span></div></div></section>
            </div>
            {pesan && <p role="alert" className="ci-notice text-destructive">{pesan}</p>}
            <footer className="ci-footer"><p className="ci-reminder"><Info />Pastikan rincian dan nominal pengeluaran sudah sesuai.</p><div className="ci-footer-actions">
              <Button type="button" variant="outline" disabled={simpan} onClick={requestExpenseClose}>Batal</Button>
              <Button type="submit" disabled={simpan || !daftarSiap}>{simpan ? "Menyimpan…" : "Simpan Pengeluaran"}</Button>
            </div></footer>
          </div>
        )}
      </form>
    </div>
  );
}

/** Salam sesuai jam Jakarta (format "HH:MM" atau "HH.MM"). */
function salamWaktu(jam: string) {
  const j = Number.parseInt(jam, 10);
  if (Number.isNaN(j)) return "Selamat datang";
  if (j >= 4 && j < 11) return "Selamat pagi";
  if (j >= 11 && j < 15) return "Selamat siang";
  if (j >= 15 && j < 18) return "Selamat sore";
  return "Selamat malam";
}

function DashboardFnbSummary() {
  const summary = useQuery({
    queryKey: ["dashboard-fnb-summary"],
    queryFn: async () => {
      const {data,error} = await rpc("fnb_order_context");
      if(error || !data || !Array.isArray((data as {orders?: unknown}).orders)) throw new Error("Pesanan belum tersedia");
      const orders = (data as {orders: {status: string}[]}).orders;
      return ["WAITING_PAYMENT","RECEIVED","PREPARING","READY"].map(status => orders.filter(order => order.status === status).length);
    },
    refetchInterval: 15000,
    retry: false,
  });
  const stages = [
    {label:"Menunggu bayar", icon:CreditCard, tone:"waiting"},
    {label:"Diterima dapur", icon:ReceiptText, tone:"received"},
    {label:"Sedang disiapkan", icon:UtensilsCrossed, tone:"preparing"},
    {label:"Siap diantar", icon:BellRing, tone:"ready"},
  ] as const;
  return <article className="panel-mewah db-fnb-summary" aria-label="Dapur Baturaden">
    <header className="db-fnb-heading db-kpi-heading"><UtensilsCrossed aria-hidden="true"/><h2>Dapur Baturaden</h2></header>
    <div className="db-fnb-stages">
      {stages.map(({label,icon:Icon,tone},i)=>{
        const count=summary.isError?undefined:summary.data?.[i];
        return <div key={tone} className="db-fnb-stage" data-tone={tone} data-active={typeof count==="number"&&count>0}><div className="db-fnb-stage-top"><Icon aria-hidden="true"/><strong className="tabular-nums">{count??"—"}</strong></div><span>{label}</span></div>;
      })}
    </div>
    {summary.isError && <p role="status" className="text-xs text-muted-foreground">Data belum tersedia.</p>}
    <Link to="/food-beverage" search={{order:1}} className="db-fnb-link">Lihat Pesanan <ChevronRight aria-hidden="true"/></Link>
  </article>;
}
