import { yearEndRoomPrice, quotedSeason, NEW_YEAR_SEASON } from '@/lib/year-end-pricing';
import { PremiumDateTime } from '@/components/premium-date-time';
import { PremiumSelect } from '@/components/premium-select';
import { usePremiumConfirmation } from '@/components/premium-confirmation';
import { RupiahInput } from '@/components/rupiah-input';
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { BedDouble, CreditCard, FileText, Info, Printer, Send, UserRound } from 'lucide-react';
import '@/components/check-in-reference.css';
import { Button } from '@/components/ui/button';
import { rupiah } from '@/lib/data-contoh';
import { rpc, useTable, useTransaksiOperasional } from '@/lib/data-live';
import { useSesiKasKonteks } from '@/lib/sesi-kas';
import { openWhatsApp } from '@/lib/whatsapp';
import { biayaTamuTambahan } from '@/lib/tamu-tambahan';
import { paketTerurut, tipeKamarTerurut } from '@/lib/urutan-pilihan';
import { featureFlags, extraGuestAktif } from '@/lib/feature-flags';
import { choosePaymentMethods, amountAfterPaymentSwitch } from '@/lib/payment-method-choice';
import { ReceiptTransactionButton } from '@/components/receipt-actions';
import { CheckInBerhasil } from '@/components/check-in-berhasil';
import { LimitedWalkInConsent, validLimitedQuote, type LimitedWalkInQuote } from '@/components/limited-walkin-consent';
import { readLimitedRecovery, rememberLimitedRecovery, clearLimitedRecovery, type LimitedRecovery } from '@/lib/limited-walkin-recovery';
import { BookingQuote } from '@/components/booking-quote';
import { KelurahanAddressInput } from '@/components/kelurahan-address-input';
import {packageStayWindow,isRoomAvailableForSlot,hasBookablePackage,previewWalkInBeforeBooking,type BookablePackage,type RoomBlock} from '@/lib/booking-slot-availability';
import { rankRoomOptions } from '@/lib/smart-room-allocation';
import { useSmartRoomSchedule } from '@/lib/use-smart-room-schedule';
import { canPreviewBookingQuote, quoteCheckInWib, type BookingQuoteDraft } from '@/lib/booking-quote';
import { usePeran } from '@/lib/peran';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import {
  createReservationCombined,
  createTrainingReservationCombined,
  minimumDpAmount,
  shouldUseCombinedPayment,
  type CombinedPaymentComponent,
} from '@/lib/combined-payments';

import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { bookingPhoneInput, canonicalIndonesianWhatsApp, findSameGuest, suggestGuests, type GuestSearchRow } from '@/lib/guest-search';
import { formatGuestWhatsAppInput, formatGuestAddress } from '@/lib/guest-entry-format';
import { latestGuestFormNote } from '@/lib/guest-form-note';
import { offerQueryKey, offerWib, offerWibFields, type Offer, type OfferDetail } from '@/lib/reservation-offers';

type DirectArgs = Database['public']['Functions']['create_direct_paid_reservation']['Args'];
type Mode = 'booking' | 'check_in' | 'offer';
type DayMode = 'weekday' | 'weekend';
type MetodePembayaran = 'Cash' | 'QRIS' | 'Transfer';

function Bidang({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="ci-operational-field">
      <span className="ci-operational-label">{label}</span>
      {children}
    </label>
  );
}

export function FormulirPemesanan({
  mode: requestedMode,
  initialRoomId = '',
  onClose,
  onSaved,
  offer,
  onOfferSaved,
}: {
  mode: Mode;
  initialRoomId?: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
  offer?: OfferDetail;
  onOfferSaved?: (item: OfferDetail) => void;
}) {
  const { posisiKode, masuk, training } = usePeran();
  const client = useQueryClient();
  // Read-only feature discovery. Freeze the choice for this form instance;
  // a missing backend keeps the previous flow, never tries a second payment path.
  const [directReady, setDirectReady] = useState<boolean | null>(requestedMode === 'check_in' || offer ? false : null);
  const [directReadError, setDirectReadError] = useState(false);
  useEffect(() => {
    if (requestedMode === 'check_in' || offer) return;
    let active = true;
    void Promise.resolve(supabase.rpc('direct_paid_reservation_ready')).then(({data,error}) => {
      if (!active) return;
      if (error && error.code !== 'PGRST202') { setDirectReadError(true); return; }
      setDirectReady(data === true);
    }).catch(() => { if (active) setDirectReadError(true); });
    return () => { active = false; };
  }, [requestedMode, offer]);
  const isDirect = directReady === true && requestedMode !== 'check_in' && !offer;
  const mode = isDirect ? 'booking' : requestedMode;
  const isOffer = mode === 'offer';
  const scheduled = mode !== 'check_in';
  const initialSlot = offer ? offerWibFields(offer.scheduled_check_in) : null;
  const pending = useRef(false);
  const directRequest = useRef<{ key: string; payload: DirectArgs } | null>(null);
  const [directUncertain, setDirectUncertain] = useState(false);
  const offerRequest = useRef<{ key: string; id: string } | null>(null);
  const [paymentVerified, setPaymentVerified] = useState(false);
  const rooms = useTable('rooms');
  const roomTypes = useTable('room_types');
  const packages = useTable('packages');
  const packagePrices = useTable('package_room_type_prices');
  const guests = useTable('guests');
  const transactions = useTransaksiOperasional();
  const financeSettings = useTable('finance_settings');

  const askConfirmation = usePremiumConfirmation();
  const [name, setName] = useState(offer?.guest_name ?? '');
  const [phone, setPhone] = useState(formatGuestWhatsAppInput(offer?.phone ?? ''));
  const filledGuestRef = useRef<string | null>(null);
  const [address, setAddress] = useState(offer?.address ?? '');
  const [addressEdited, setAddressEdited] = useState(false);
  const [guestRequest, setGuestRequest] = useState('');
  const [extraGuests, setExtraGuests] = useState('0');
  const [roomId, setRoomId] = useState(offer?.room_id ?? initialRoomId);
  const [packageId, setPackageId] = useState(offer?.package_id ?? '');
  const [dayMode, setDayMode] = useState<DayMode>('weekday');
  const [dayModeDate, setDayModeDate] = useState('');
  const [scheduledDate, setScheduledDate] = useState(initialSlot?.date ?? '');
  const [scheduledTime, setScheduledTime] = useState(initialSlot?.time ?? '');
  const [clockMs,setClockMs]=useState(()=>Date.now());
  useEffect(()=>{
    if(scheduled)return;
    const update=()=>setClockMs(Date.now());
    const id=window.setInterval(update,30_000);
    window.addEventListener('focus',update);
    return()=>{window.clearInterval(id);window.removeEventListener('focus',update);};
  },[scheduled]);
  const [methods, setMethods] = useState<MetodePembayaran[]>([]);
  const [nominal, setNominal] = useState<Record<string, string>>({});
  const method = methods[0] ?? '';
  const amount = nominal[method] ?? '0';
  const setAmount = (v: string) => { const selected = methods[0]; if (selected) setNominal(n => ({ ...n, [selected]: v })); };
  const [paymentIdempotencyKeys, setPaymentIdempotencyKeys] = useState<Record<string, string>>({});
  function toggleMethod(m: MetodePembayaran) {
    if (offer) setPaymentVerified(false);
    const next = choosePaymentMethods(methods, m, featureFlags.combinedPayment && !offer);
    const adding = !methods.includes(m);
    setNominal(current => {
      if (!featureFlags.combinedPayment || offer) return amountAfterPaymentSwitch(current, methods, m, false);
      if (adding) return { ...current, [m]: current[m] ?? '' };
      const amounts = { ...current };
      if (!next.includes(m)) delete amounts[m];
      return amounts;
    });
    if (adding) setPaymentIdempotencyKeys(keys => ({ ...keys, [m]: keys[m] ?? crypto.randomUUID() }));
    setMethods(next);
    setError('');
  }
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNumber, setSavedNumber] = useState('');
  const [limitedReady, setLimitedReady] = useState(false);
  const [limitedQuote, setLimitedQuote] = useState<LimitedWalkInQuote|null>(null);
  const [limitedError, setLimitedError] = useState('');
  const [limitedUncertain, setLimitedUncertain] = useState(false);
  const limitedPayload = useRef<Record<string,unknown>|null>(null);
  const [recoveryActor,setRecoveryActor]=useState('');
  const [recovery,setRecovery]=useState<LimitedRecovery|null>(null);
  const [recoveryChecked,setRecoveryChecked]=useState(false);
  const [recoveryError,setRecoveryError]=useState('');
  useEffect(()=>{
    if(mode!=='check_in')return;
    let alive=true;
    const check=async()=>{
      try{
        const {data,error}=await supabase.auth.getUser();
        if(error||!data.user)throw Error('Sesi pengguna belum dapat diverifikasi');
        if(!alive)return;
        setRecoveryActor(data.user.id);
        setRecovery(readLimitedRecovery(window.localStorage,data.user.id));
        setRecoveryError('');setRecoveryChecked(true);
      }catch{if(alive){setRecoveryError('Status transaksi sebelumnya belum dapat diperiksa. Muat ulang atau hubungi Owner.');setRecoveryChecked(false);}}
    };
    void check();
    const changed=(event:StorageEvent)=>{if(event.key?.startsWith('b25:limited-walkin:pending:'))void check();};
    window.addEventListener('storage',changed);
    return()=>{alive=false;window.removeEventListener('storage',changed);};
  },[mode,masuk,posisiKode]);
  const [searchFocus, setSearchFocus] = useState<'name' | 'phone' | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [lastRequestFingerprint, setLastRequestFingerprint] = useState('');
  const {
    sessionId,
    activeSession,
    needsAssistedContext,
    isTraining,
    trainingStatus,
    loading: sessionLoading,
    error: sessionError,
  } = useSesiKasKonteks();

  useEffect(()=>{
    setLimitedReady(false);
    if(mode!=='check_in'||isTraining||!sessionId||offer)return;
    let active=true;
    // Old LIVE databases have no RPC; fail closed, retaining the old form.
    void rpc('limited_walkin_ready').then(r=>{if(active&&!r.error)setLimitedReady(r.data===true);}).catch(()=>{});
    return()=>{active=false;};
  },[mode,isTraining,sessionId,offer,masuk,posisiKode]);
  const [suggestionIndex, setSuggestionIndex] = useState(-1);
  const guestLookupId = useId();
  const canSearch = canPreviewBookingQuote('booking', posisiKode, masuk) && !offer;
  const [remoteGuests, setRemoteGuests] = useState<{ key: string; rows: GuestSearchRow[] }>({ key: '', rows: [] });
  const term = searchFocus === 'name' ? name.trim() : phone.trim();
  const searchKey = searchFocus + ':' + term;
  useEffect(() => {
    if (!canSearch || !searchFocus || (searchFocus === 'name' ? term.length < 2 : term.replace(/\D/g, '').length < 3)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const { data, error } = await supabase.rpc('search_reservation_guests', { _field: searchFocus, _term: term });
          if (!cancelled && !error) setRemoteGuests({ key: searchKey, rows: data ?? [] });
        } catch { /* Keep existing RLS-scoped results and manual entry when the new RPC is unavailable. */ }
      })();
    }, 180);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [canSearch, searchFocus, searchKey, term]);
  const guestRows = remoteGuests.key === searchKey
    ? [...new Map([...remoteGuests.rows, ...guests.rows].map(row => [row.id, row])).values()]
    : guests.rows;
  const matchedGuest = canSearch ? findSameGuest([...remoteGuests.rows, ...guests.rows], phone) : undefined;
  // Reuse the same guest-specific notes shown in Detail Tamu; do not read room/HK work logs.
  const noteGuest = matchedGuest ?? (offer ? findSameGuest(guests.rows, phone) : undefined);
  const noteGuestId = noteGuest?.id ?? '';
  const guestNotes = useTable('guest_notes', Boolean(noteGuestId), {
    column: 'guest_id', value: noteGuestId,
  });
  const noteText = !noteGuestId ? '—' :
    guestNotes.error ? 'Catatan belum dapat dimuat' :
    guestNotes.loading ? 'Memuat catatan…' :
    latestGuestFormNote(noteGuestId, guestNotes.rows,
      guests.rows.find(guest => guest.id === noteGuestId)?.notes);
  useEffect(() => {
    if (!matchedGuest) { filledGuestRef.current = null; return; }
    if (filledGuestRef.current === matchedGuest.id) return;
    filledGuestRef.current = matchedGuest.id;
    setAddress(matchedGuest.address);
    setAddressEdited(false);
  }, [matchedGuest?.id]);
  const suggestions = canSearch ? suggestGuests(guestRows, searchFocus, name, phone) : [];
  function lookupAttributes(field: 'name' | 'phone') {
    if (!canSearch) return {};
    const expanded = searchFocus === field && suggestions.length > 0;
    const listId = guestLookupId + '-' + field;
    return {
      role: 'combobox',
      'aria-autocomplete': 'list' as const,
      'aria-expanded': expanded,
      'aria-controls': expanded ? listId : undefined,
      'aria-activedescendant': expanded && suggestionIndex >= 0 ? listId + '-' + suggestionIndex : undefined,
    };
  }
  function focusGuest(field: 'name' | 'phone') {
    setSearchFocus(field);
    setSuggestionIndex(-1);
  }
  function navigateGuests(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') { setSearchFocus(null); return; }
    if (!suggestions.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setSuggestionIndex(current => current < 0 ? (step > 0 ? 0 : suggestions.length - 1) : (current + step + suggestions.length) % suggestions.length);
    }
    if (event.key === 'Enter' && suggestions[suggestionIndex]) {
      event.preventDefault();
      pilihTamu(suggestions[suggestionIndex]);
    }
  }

  function pilihTamu(guest: GuestSearchRow) {
    setName(guest.full_name);
    setPhone(formatGuestWhatsAppInput(guest.phone));
    filledGuestRef.current = guest.id;
    setAddress(guest.address);
    setAddressEdited(false);
    setSearchFocus(null);
  }

  const selectedRoom = rooms.rows.find(room => room.id === roomId);
  const selectedRoomType = roomTypes.rows.find(roomType => roomType.id === selectedRoom?.room_type_id);
  const selectedPackage = packages.rows.find(pack => pack.id === packageId);

  function priceForRoomType(typeId:string,targetPackageId:string,targetDayMode=dayMode){
    const type=roomTypes.rows.find(row=>row.id===typeId);
    if(!type?.pricing_group)return 0;
    const price=packagePrices.rows.find(item=>
      item.package_id===targetPackageId&&item.pricing_group===type.pricing_group);
    if (!price) return 0;
    const start = scheduled ? quoteCheckInWib(scheduledDate, scheduledTime) : clockMs;
    const duration = packages.rows.find(p => p.id === targetPackageId)?.duration_minutes;
    return yearEndRoomPrice(duration, type.pricing_group, start, Number(targetDayMode==='weekday'?price.weekday_price:price.weekend_price));
  }
  function priceForPackage(targetPackageId: string, targetDayMode = dayMode) {
    return selectedRoom?priceForRoomType(selectedRoom.room_type_id,targetPackageId,targetDayMode):0;
  }

  const selectedPrice = offer ? Number(offer.total) : selectedPackage ? priceForPackage(selectedPackage.id) : 0;
  const jumlahTamu = 2 + Math.max(0, Math.floor(Number(extraGuests) || 0));
  const extra = biayaTamuTambahan(jumlahTamu);
  const total = selectedPrice + extra.total;
  const paymentTotal = methods.reduce((sum, m) => sum + Math.max(0, Number(nominal[m]) || 0), 0);

  const setting = financeSettings.rows[0];
  const extraGuestOn = typeof window !== 'undefined' && extraGuestAktif(window.location.hostname);
  const showQuote = !offer && canPreviewBookingQuote(scheduled ? 'booking' : mode, posisiKode, masuk);
  const [quoteDp, setQuoteDp] = useState<{
    setting: { minimum_dp_mode: string; minimum_dp_value: number } | null;
    loading: boolean;
  }>({ setting: null, loading: true });
  useEffect(() => {
    if (!showQuote) return;
    let cancelled = false;
    setQuoteDp({ setting: null, loading: true });
    async function readQuoteDp() {
      try {
        const { data, error } = await supabase.rpc('get_booking_quote_minimum_dp');
        if (!cancelled) setQuoteDp({ setting: error ? null : data?.[0] ?? null, loading: false });
      } catch {
        if (!cancelled) setQuoteDp({ setting: null, loading: false });
      }
    }
    void readQuoteDp();
    return () => { cancelled = true; };
  }, [showQuote, posisiKode]);
  const quoteMinimumDp = minimumDpAmount(total, quoteDp.setting);
  const minimumDp = isDirect ? quoteMinimumDp : offer?.minimum_dp ?? minimumDpAmount(total, setting);
  const quoteDraft: BookingQuoteDraft = {
    name: matchedGuest?.full_name ?? name,
    phone: bookingPhoneInput(phone),
    roomNumber: selectedRoom?.active ? selectedRoom.room_number : '',
    roomType: selectedRoomType?.name ?? '',
    packageName: selectedPackage?.active ? selectedPackage.name : '',
    checkIn: quoteCheckInWib(scheduledDate, scheduledTime) ?? '',
    guestCount: jumlahTamu,
    dayMode,
    roomPrice: selectedPrice,
    extraCharge: extra.total,
    total,
    minimumDp: quoteMinimumDp === null ? null : Math.ceil(quoteMinimumDp),
    dpMode: quoteDp.setting?.minimum_dp_mode,
    dpValue: quoteDp.setting ? Number(quoteDp.setting.minimum_dp_value) : undefined,
  };
  // Guest autocomplete is optional: a staff member can create a reservation
  // with manually entered guest details even if the guest index cannot load.
  // Only room, package, pricing and the official DP must block submission.
  const quoteData = [rooms, roomTypes, packages, packagePrices];
  const quoteLoading = quoteDp.loading || quoteData.some(source => source.loading);
  const quoteLoadError = quoteData.some(source => Boolean(source.error));
  const quoteDayReady = Boolean(scheduledDate && dayModeDate === scheduledDate);

  useEffect(() => {
    if (mode === 'check_in' && methods.length === 1 && selectedPrice > 0) {
      const selectedMethod = methods[0];
      if (!selectedMethod) return;
      setNominal((current) => current[selectedMethod] === String(total)
        ? current : { ...current, [selectedMethod]: String(total) });
    }
  }, [mode, methods, selectedPrice, total]);

  // The date/time is chosen first for Reservasi so all room/type/package
  // options below reflect the actual requested stay. LIVE RPC rechecks at save.
  const wibToday=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',
    year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(clockMs));
  const operatingDate=scheduled?scheduledDate:wibToday;
  const slotCheckIn=scheduled?quoteCheckInWib(scheduledDate,scheduledTime):
    new Date(clockMs).toISOString();
  const slotStartMs=slotCheckIn&&Number.isFinite(Date.parse(slotCheckIn))
    ? Date.parse(slotCheckIn):null;
  // Empty reservation date must never count as an already verified season.
  const dayModeReady=Boolean(operatingDate)&&dayModeDate===operatingDate;
  const typedPackages=paketTerurut(packages.rows) as BookablePackage[];
  const adviceEnabled = masuk && !offer && !isTraining && !training.is_training && !sessionLoading &&
    ['owner','receptionist','supervisor'].includes(posisiKode ?? '');
  const adviceSchedule = useSmartRoomSchedule(adviceEnabled, posisiKode ?? '');
  // When the counted active schedule is complete, use it for the existing
  // availability preview. Otherwise preserve the legacy manual workflow.
  const scheduledTransactions=adviceSchedule.complete ? adviceSchedule.rows :
    transactions.rows as (RoomBlock & {id:string})[];
  const limitedEnabled=limitedReady&&!scheduled&&!offer&&!isTraining;
  const availableRooms=rooms.rows.filter(room=>room.active&&
    (offer?.room_id===room.id || (dayModeReady && (limitedEnabled
      ? slotStartMs!==null&&typedPackages.some(pack=>priceForRoomType(room.room_type_id,pack.id)>0&&previewWalkInBeforeBooking(room,packageStayWindow(pack,slotStartMs),scheduledTransactions).kind!=='blocked')
      : hasBookablePackage(room,typedPackages,slotStartMs,scheduled,scheduledTransactions,priceForRoomType)))));
  const [typeChoice, setTypeChoice] = useState('');
  const activeTypeId = typeChoice || selectedRoom?.room_type_id || '';
  const eligibleRoomsOfType=availableRooms.filter(room=>room.room_type_id===activeTypeId)
    .sort((a,b)=>a.room_number.localeCompare(b.room_number,'id',{numeric:true}));
  const recommendations = rankRoomOptions(eligibleRoomsOfType, adviceSchedule.rows, activeTypeId,
    typedPackages, packageId, slotStartMs ?? NaN, scheduled,
    adviceSchedule.complete && dayModeReady &&
      [rooms,roomTypes,packages,packagePrices,transactions].every(source=>!source.loading&&!source.error),
    limitedEnabled, priceForRoomType, Date.now());
  const recommendedRoom = recommendations[0];
  const roomsOfType = [
    ...recommendations.map(row=>row.room),
    ...eligibleRoomsOfType.filter(room=>!recommendations.some(row=>row.room.id===room.id)),
  ];
  const typesWithRooms=tipeKamarTerurut(roomTypes.rows.filter(t=>
    availableRooms.some(r=>r.room_type_id===t.id)));
  const paketUrut=typedPackages.filter(pack=>{
    if(!selectedRoom || !dayModeReady || slotStartMs===null)return false;
    if(priceForPackage(pack.id)<=0)return false;
    const window=packageStayWindow(pack,slotStartMs);
    return limitedEnabled
      ? previewWalkInBeforeBooking(selectedRoom,window,scheduledTransactions).kind!=='blocked'
      : !!window&&isRoomAvailableForSlot(selectedRoom,window,scheduledTransactions,scheduled);
  });
  const walkinPreview=limitedEnabled&&selectedRoom&&selectedPackage&&slotStartMs!==null
    ? previewWalkInBeforeBooking(selectedRoom,packageStayWindow(selectedPackage,slotStartMs),scheduledTransactions):null;
  const selectedRoomUnavailable=!offer&&Boolean(selectedRoom)&&
    dayModeReady&&slotStartMs!==null&&
    !availableRooms.some(room=>room.id===roomId);
  const selectedPackageUnavailable=!offer&&Boolean(selectedPackage)&&
    dayModeReady&&slotStartMs!==null&&
    !paketUrut.some(pack=>pack.id===packageId);
  // Show a UI-only estimate for a new reservation; use the saved server snapshot
  // for a reservation being verified. Never change the submission payload.
  const reservationWindow = (isOffer || isDirect) && selectedRoom && selectedPackage && slotStartMs !== null &&
    dayModeReady && !selectedRoomUnavailable && !selectedPackageUnavailable
    ? packageStayWindow(selectedPackage, slotStartMs) : null;
  const reservationCheckout = offer ? Date.parse(offer.scheduled_check_out) : reservationWindow?.endMs;
  useEffect(()=>{
    if(saving||savedNumber||limitedQuote||pending.current||offer||!dayModeReady||slotStartMs===null)return;
    // Do not erase a selected room during the advisory schedule refresh.
    if(adviceEnabled && !adviceSchedule.complete)return;
    if(roomId&&!availableRooms.some(room=>room.id===roomId)){
      setRoomId('');setPackageId('');setTypeChoice('');
    }else if(packageId&&!paketUrut.some(pack=>pack.id===packageId)){
      setPackageId('');
    }
  // Eligibility derived from server-refreshed inventory, transactions and season.
  },[saving,savedNumber,limitedQuote,limitedEnabled,offer,dayModeReady,slotStartMs,roomId,packageId,
     rooms.rows,transactions.rows,adviceSchedule.rows,adviceSchedule.complete,packages.rows,packagePrices.rows,roomTypes.rows,dayMode]);

  const dataLoading =
    rooms.loading || roomTypes.loading || packages.loading || packagePrices.loading ||
    guests.loading || transactions.loading || financeSettings.loading || sessionLoading;

  const dataError =
    rooms.error || roomTypes.error || packages.error || packagePrices.error ||
    guests.error || transactions.error || financeSettings.error || sessionError;

  const fieldClass =
    'mt-1 h-11 w-full rounded-xl border border-input bg-background px-3 text-foreground outline-none focus:border-primary';
  const readClass = `${fieldClass} flex items-center bg-secondary/60 font-semibold`;

  function handleRoomChange(nextRoomId: string) {
    setRoomId(nextRoomId);
    setPackageId('');
    setAmount('0');
    setError('');
  }

  useEffect(() => {
    let cancelled = false;
    async function resolveDayMode() {
      let operationalDate: string;
      if (scheduled) {
        if (!scheduledDate) return;
        operationalDate = scheduledDate;
      } else {
        operationalDate = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format(new Date());
      }
      const { data, error: dayModeError } = await rpc('get_operational_day_mode', { _calendar_date: operationalDate });
      if (cancelled) return;
      if (dayModeError || (data !== 'weekday' && data !== 'weekend')) {
        setDayModeDate('');
        setError('Jenis hari gagal ditentukan dari kalender operasional.');
        return;
      }
      const nextDayMode = data as DayMode;
      setDayMode(nextDayMode);
      setDayModeDate(operationalDate);
    }
    void resolveDayMode();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, scheduledDate, wibToday]);

  function handlePackageChange(nextPackageId: string) {
    setPackageId(nextPackageId);
    setError('');
    if (mode === 'check_in') setAmount(nextPackageId ? String(priceForPackage(nextPackageId)) : '0');
  }

  async function saveOffer() {
    const canonicalPhone = canonicalIndonesianWhatsApp(phone);
    // Check one requirement at a time. The previous shared error concealed a
    // harmless guest-directory read failure as an invalid future date.
    if (!showQuote) {
      setError('Akun ini belum memiliki akses membuat Reservasi. Muat ulang profil atau hubungi Owner.');
      return;
    }
    if (quoteLoading) {
      setError('Sedang memeriksa kamar, tarif, dan DP resmi. Coba simpan setelah pemeriksaan selesai.');
      return;
    }
    if (quoteLoadError) {
      const details = [rooms, roomTypes, packages, packagePrices]
        .map(source => source.error).filter(Boolean).join('; ');
      setError('Data kamar atau tarif resmi gagal dimuat. Muat ulang formulir. ' + details);
      return;
    }
    if (!quoteDayReady) {
      setError('Season dan tarif tanggal Check-in masih diverifikasi. Pilih kembali tanggal jika belum muncul.');
      return;
    }
    if (selectedRoomUnavailable||selectedPackageUnavailable||
       !paketUrut.some(pack=>pack.id===packageId)) {
      setError('Kamar atau paket tidak tersedia untuk tanggal/jam Check-in yang dipilih.');
      return;
    }
    if (quoteMinimumDp === null) {
      setError('Minimum DP resmi tidak dapat dibaca. Minta Owner memeriksa pengaturan DP.');
      return;
    }
    if (!quoteDraft.checkIn) {
      setError('Tanggal dan jam check-in tidak valid. Pilih tanggal besok atau tanggal lain di masa depan.');
      return;
    }
    if (!selectedRoom?.active || !selectedRoomType || !selectedPackage?.active || selectedPrice <= 0) {
      setError('Kamar, paket, atau tarif resmi belum tersedia. Pilih kamar dan paket yang aktif.');
      return;
    }
    if (!name.trim() && !matchedGuest?.full_name.trim()) {
      setError('Nama tamu wajib diisi.');
      return;
    }
    if (!address.trim()) {
      setError('Alamat tamu wajib diisi.');
      return;
    }
    if (!canonicalPhone) {
      setError('Nomor WhatsApp Indonesia tidak valid. Gunakan 08…, 62…, atau +62….');
      return;
    }
    const data = {
      _name: matchedGuest?.full_name ?? name, _phone: canonicalPhone, _address: addressEdited ? formatGuestAddress(address) : address.trim(),
      _room: roomId, _package: packageId, _start: quoteDraft.checkIn,
      _guest_request: guestRequest.trim(),
    };
    const key = JSON.stringify(data);
    if (offerRequest.current?.key !== key) offerRequest.current = { key, id: crypto.randomUUID() };
    pending.current = true;
    setSaving(true);
    try {
      const response = await supabase.rpc('create_reservation_offer_with_request', { ...data, _id: offerRequest.current.id });
      if (response.error || !response.data) throw new Error(response.error?.message ?? 'Permintaan reservasi belum dapat disimpan.');
      const item = response.data as unknown as OfferDetail;
      void client.invalidateQueries({ queryKey: offerQueryKey });
      if (item.status !== 'DRAFT' && item.status !== 'SENT') {
        toast.error(item.reason ?? 'Reservasi tidak lagi aktif. Lihat Riwayat Reservasi di Detail Tamu.');
      } else {
        toast.success('Reservasi tersimpan. Periksa kartu QRIS, unduh JPG, lalu kirim melalui WhatsApp secara manual.');
        onOfferSaved?.(item);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Penyimpanan belum dapat dikonfirmasi. Coba lagi.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  async function submitDirect(payload: DirectArgs) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    try {
      const {data, error: failure} = await supabase.rpc('create_direct_paid_reservation', payload);
      if (failure) {
        // PostgreSQL errors roll back the transaction. Transport or gateway
        // uncertainty must replay the frozen request, never a new payment.
        const code = failure.code ?? '';
        setDirectUncertain(directUncertain || !/^[0-9A-Z]{5}$/.test(code) || code.startsWith('08') || code.startsWith('57'));
        setError(failure.message);
        return;
      }
      const result = data as {transaction_number?: string} | null;
      if (!result?.transaction_number) throw new Error('Hasil penyimpanan belum pasti.');
      setDirectUncertain(false);
      setSavedNumber(result.transaction_number);
      void client.invalidateQueries({queryKey: offerQueryKey});
      void onSaved().catch(() => toast.error('Booking tersimpan. Muat ulang untuk memperbarui tampilan.'));
    } catch {
      setDirectUncertain(true);
      setError('Hasil penyimpanan belum pasti. Coba lagi dengan data yang sama.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || limitedQuote || directReady === null || directReadError) return;
    if(mode==='check_in'&&(!recoveryChecked||recovery||recoveryError)){setError('Periksa hasil transaksi sebelumnya dahulu.');return;}
    setError('');
    if (isOffer) { await saveOffer(); return; }
    if (isDirect ? (quoteLoading || quoteLoadError || transactions.loading || transactions.error || sessionLoading || sessionError) : (dataError || dataLoading)) { setError('Data belum siap. Coba lagi sebentar.'); return; }
    if (!dayModeReady || slotStartMs===null || selectedRoomUnavailable ||
      selectedPackageUnavailable || !paketUrut.some(pack=>pack.id===packageId)) {
      setError('Season, kamar, atau paket belum tersedia untuk waktu Check-in yang dipilih. Perbarui pilihan.');
      return;
    }

    const normalizedPhone = bookingPhoneInput(matchedGuest?.phone ?? phone);
    const normalizedName = matchedGuest?.full_name ?? name.trim();
    const normalizedAddress = addressEdited ? formatGuestAddress(address) : address.trim();
    const payment = Number(amount);
    const scheduledCheckIn = mode === 'booking' && scheduledDate && scheduledTime
      ? `${scheduledDate}T${scheduledTime}:00+07:00` : null;

    if (mode === 'booking' && !scheduledCheckIn) { setError('Tanggal dan jam check-in wajib dipilih.'); return; }
    if (
      !normalizedName || normalizedName.length > 100 ||
      !/^[0-9+]{8,16}$/.test(normalizedPhone) ||
      (!normalizedAddress || normalizedAddress.length > 500)
    ) { setError('Periksa nama, alamat, dan nomor WA (8–16 angka).'); return; }
    if (methods.length === 0) { setError('Pilih metode pembayaran sesuai transaksi nyata.'); return; }
    if (methods.length > 1 && !featureFlags.combinedPayment) {
      setError('Pembayaran gabungan belum diaktifkan. Pilih satu metode pembayaran sampai backend siap.');
      return;
    }
    if (extra.tambahan > 0 && !extraGuestOn) {
      setError('Biaya tamu tambahan belum dapat dicatat sistem. Pembaruan database menunggu persetujuan Owner; sementara isi maksimal 2 tamu.');
      return;
    }
    if (!availableRooms.some(room => room.id === roomId) || !selectedPackage?.active) {
      setError('Pilih kamar tersedia dan paket aktif.'); return;
    }
    if (!selectedRoomType?.pricing_group || selectedPrice <= 0) {
      setError('Harga resmi untuk kamar dan paket ini belum tersedia.'); return;
    }
    if (methods.some(m => !Number.isFinite(Number(nominal[m])) || Number(nominal[m]) <= 0) || paymentTotal > total || !methods.every(m => ['Cash', 'QRIS', 'Transfer'].includes(m))) {
      setError('Setiap nominal metode harus positif dan jumlah pembayaran tidak boleh melebihi total tagihan.'); return;
    }
    if (isDirect && quoteMinimumDp === null) { setError('Minimum DP resmi belum tersedia.'); return; }
    if (mode === 'booking' && minimumDp !== null && paymentTotal < minimumDp) {
      const dpConfig = isDirect ? quoteDp.setting : setting;
      const dpBasis = dpConfig?.minimum_dp_mode === 'PERCENTAGE'
        ? `${Number(dpConfig.minimum_dp_value)}% dari total tagihan`
        : 'sesuai pengaturan Owner';
      setError(`DP minimum adalah ${rupiah(minimumDp)} (${dpBasis}).`); return;
    }
    if (!sessionId || needsAssistedContext) {
      setError(needsAssistedContext
        ? 'Pilih sesi bantuan aktif di halaman Keuangan sebelum menyimpan transaksi.'
        : 'Buka sesi kas aktif sebelum menyimpan transaksi.');
      return;
    }
    if (mode === 'check_in' && paymentTotal !== total) {
      setError('Pembayaran check-in langsung harus sama dengan harga resmi.'); return;
    }

    if (offer) {
      if (!paymentVerified || isTraining || methods.length !== 1) {
        setError('Konfirmasi penerimaan pembayaran, pilih satu metode, dan gunakan sesi non-Training.');
        return;
      }
      pending.current = true;
      setSaving(true);
      try {
        const { data, error: failure } = await supabase.rpc('transition_reservation_offer', {
          _id: offer.id, _action: 'convert', _amount: paymentTotal, _method: method, _session: sessionId, _payment_verified: paymentVerified,
        });
        if (failure || !data) throw new Error(failure?.message ?? 'Booking belum dapat dikonfirmasi.');
        const result = data as unknown as Offer;
        void client.invalidateQueries({ queryKey: offerQueryKey });
        if (result.status !== 'CONVERTED' || !result.transaction_number) {
          setError(result.reason ?? 'Reservasi tidak lagi aktif.');
          return;
        }
        setSavedNumber(result.transaction_number);
        toast.success('Booking resmi berhasil disimpan.');
        void onSaved().catch(() => toast.error('Booking tersimpan. Muat ulang untuk memperbarui tampilan.'));
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : 'Booking belum dapat dikonfirmasi. Coba lagi dengan reservasi yang sama.');
      } finally {
        pending.current = false;
        setSaving(false);
      }
      return;
    }

    if (isDirect) {
      const canonical = canonicalIndonesianWhatsApp(matchedGuest?.phone ?? phone);
      if (!canonical || !scheduledCheckIn || !reservationCheckout || !sessionId) {
        setError('Periksa WhatsApp, jadwal dan sesi kas.'); return;
      }
      const payload = {
        _room: roomId, _package: packageId, _name: normalizedName, _phone: canonical,
        _address: normalizedAddress, _start: scheduledCheckIn, _end: new Date(reservationCheckout).toISOString(),
        _day: dayMode, _total: total, _guest_count: jumlahTamu,
        _payments: methods.map(m => ({method: m, amount: Number(nominal[m])})),
        _session: sessionId, _guest_request: guestRequest.trim(),
      };
      const key = JSON.stringify(payload);
      if (directRequest.current?.key !== key) directRequest.current = {key, payload: {...payload, _id: crypto.randomUUID()}};
      await submitDirect(directRequest.current.payload);
      return;
    }

    const requestFingerprint = JSON.stringify({
      mode, roomId, packageId, normalizedName, normalizedPhone, normalizedAddress,
      payments: methods.map(m => ({ method: m, amount: Number(nominal[m]) || 0 })), dayMode, scheduledCheckIn, sessionId, guestCount: jumlahTamu,
    });
    const requestKey = lastRequestFingerprint && lastRequestFingerprint !== requestFingerprint
      ? crypto.randomUUID() : idempotencyKey;
    const componentKeys = { ...paymentIdempotencyKeys };
    if (lastRequestFingerprint && lastRequestFingerprint !== requestFingerprint) methods.forEach(m => { componentKeys[m] = crypto.randomUUID(); });
    if (requestKey !== idempotencyKey) setIdempotencyKey(requestKey);
    setLastRequestFingerprint(requestFingerprint);
    setSaving(true);

    const reservationArgs = {
      _mode: mode,
      _room_id: roomId,
      _package_id: packageId,
      _name: normalizedName,
      _phone: normalizedPhone,
      _address: normalizedAddress,
      _amount: payment,
      _method: method,
      _day_mode: dayMode,
      _idempotency_key: requestKey,
      _session_id: sessionId || null,
      _scheduled_check_in: scheduledCheckIn,
      ...(extraGuestOn ? { _guest_count: jumlahTamu } : {}),
    };
    const combinedArgs = {
      _mode: mode, _room_id: roomId, _package_id: packageId, _name: normalizedName,
      _phone: normalizedPhone, _address: normalizedAddress,
      _payments: methods.map(m => ({ method: m, amount: Number(nominal[m]), idempotency_key: componentKeys[m] })) as CombinedPaymentComponent[],
      _day_mode: dayMode, _request_idempotency_key: requestKey, _request_fingerprint: requestFingerprint,
      _session_id: sessionId || null,
      _scheduled_check_in: scheduledCheckIn,
      ...(extraGuestOn ? { _guest_count: jumlahTamu } : {}),
    };
    if(walkinPreview?.kind==='limited'){
      pending.current=true;
      try {
        const response=await rpc('quote_limited_walkin',{_room_id:roomId,_package_id:packageId,_session_id:sessionId,_guest_count:jumlahTamu});
        if(response.error||!response.data)throw new Error(response.error?.message??'Penawaran durasi belum tersedia');
        const q=response.data;
        const quote:LimitedWalkInQuote={quoteId:q.quote_id,roomId:q.room_id,packageId:q.package_id,limitingBookingId:q.booking_id,
          roomLabel:(selectedRoomType?.name??'')+' — Kamar '+(selectedRoom?.room_number??''),
          packageLabel:selectedPackage?.name??'',startMs:Date.parse(q.started_at),normalEndMs:Date.parse(q.normal_end),endMs:Date.parse(q.deadline),totalPrice:Number(q.total_price)};
        if(!validLimitedQuote(quote)||quote.roomId!==roomId||quote.packageId!==packageId||quote.totalPrice!==total||quote.endMs<=Date.now())throw new Error('Jadwal atau harga berubah. Perbarui pilihan.');
        // Freeze the exact consent payload. Retries cannot alter payment keys,
        // guest data, session, or booking deadline. New quote = new request.
        const limitedKey=crypto.randomUUID();
        limitedPayload.current={...combinedArgs,_guest_count:jumlahTamu,_request_idempotency_key:limitedKey,
          _request_fingerprint:JSON.stringify({requestFingerprint,quoteId:quote.quoteId}),_quote_id:quote.quoteId,_consent:true,
          _payments:methods.map(m=>({method:m,amount:Number(nominal[m]),idempotency_key:crypto.randomUUID()}))};
        setLimitedError('');setLimitedUncertain(false);setLimitedQuote(quote);
      } catch(e){setError(e instanceof Error?e.message:'Penawaran durasi gagal dimuat.');}
      finally{pending.current=false;setSaving(false);}
      return;
    }
    const combined = shouldUseCombinedPayment(methods.length, featureFlags.combinedPayment);
    const { data, error: failure } = combined
      ? await (isTraining ? createTrainingReservationCombined(combinedArgs) : createReservationCombined(combinedArgs))
      : await rpc(isTraining ? 'create_training_reservation' : 'create_reservation', reservationArgs);
    setSaving(false);
    if (failure) { setError(failure.message); return; }
    setIdempotencyKey(crypto.randomUUID());
    setPaymentIdempotencyKeys(Object.fromEntries(methods.map(m => [m, crypto.randomUUID()])));
    setLastRequestFingerprint('');
    setSavedNumber(data?.transaction_number ?? data);
    await onSaved();
  }

  async function confirmLimited(quote:LimitedWalkInQuote){
    if(pending.current||!limitedQuote||quote.quoteId!==limitedQuote.quoteId||!limitedPayload.current)return;
    pending.current=true;setSaving(true);setLimitedError('');
    let saved='';
    let dispatched=false;
    try {
      const {data:authData,error:authError}=await supabase.auth.getUser();
      if(authError||!authData.user||authData.user.id!==recoveryActor)throw Error('Sesi berubah; periksa transaksi sebelumnya.');
      const marker={quoteId:quote.quoteId,requestKey:String(limitedPayload.current['_request_idempotency_key'])};
      rememberLimitedRecovery(window.localStorage,recoveryActor,marker);
      setRecovery(marker);
      dispatched=true;
      const r=await rpc('commit_limited_walkin',limitedPayload.current);
      if(r.error){
        // Keep the marker on any error; only the authoritative reconciliation can release it.
        setLimitedUncertain(true);
        setLimitedError(r.error.message);return;
      }
      if(typeof r.data?.transaction_number!=='string'||!r.data.transaction_number){setLimitedUncertain(true);setLimitedError('Hasil belum terkonfirmasi. Ulangi permintaan yang sama; jangan buat transaksi baru.');return;}
      saved=r.data.transaction_number;
      clearLimitedRecovery(window.localStorage,recoveryActor,marker);
      setRecovery(null);
      limitedPayload.current=null;setLimitedQuote(null);setLimitedUncertain(false);
      setSavedNumber(saved);
      setIdempotencyKey(crypto.randomUUID());
      setPaymentIdempotencyKeys(Object.fromEntries(methods.map(m=>[m,crypto.randomUUID()])));
      setLastRequestFingerprint('');
    } catch(e){
      if(dispatched||limitedUncertain||recovery){setLimitedUncertain(true);setLimitedError('Hasil belum terkonfirmasi. Periksa transaksi sebelumnya.');}
      else setLimitedError(e instanceof Error?e.message:'Konfirmasi belum dikirim. Periksa sesi atau penyimpanan browser.');
    }
    finally{pending.current=false;setSaving(false);}
    if(saved)void onSaved().catch(()=>toast.error('Transaksi tersimpan. Muat ulang tampilan.'));
  }
  async function reconcileLimited(){
    if(!recovery||!recoveryActor||pending.current)return;
    pending.current=true;setSaving(true);setRecoveryError('');
    try{
      const {data:authData,error:authError}=await supabase.auth.getUser();
      if(authError||authData.user?.id!==recoveryActor)throw Error('Sesi berubah. Masuk dengan akun yang sama.');
      const r=await rpc('reconcile_limited_walkin',{_quote_id:recovery.quoteId,_request_key:recovery.requestKey});
      if(r.error)throw Error(r.error.message);
      if(r.data?.status==='COMMITTED'&&typeof r.data.transaction_number==='string'&&r.data.transaction_number){
        clearLimitedRecovery(window.localStorage,recoveryActor,recovery);setRecovery(null);setLimitedQuote(null);limitedPayload.current=null;setLimitedUncertain(false);
        setSavedNumber(r.data.transaction_number);
        void onSaved().catch(()=>toast.error('Transaksi tersimpan. Muat ulang tampilan.'));
      }else if(r.data?.status==='EXPIRED_NOT_COMMITTED'){
        clearLimitedRecovery(window.localStorage,recoveryActor,recovery);setRecovery(null);setLimitedQuote(null);limitedPayload.current=null;setLimitedUncertain(false);
        setLimitedError('');setError('Server memastikan transaksi sebelumnya tidak tersimpan. Buat penawaran baru.');
      }else if(r.data?.status==='PENDING'){
        setRecoveryError('Hasil belum pasti. Periksa kembali setelah penawaran kedaluwarsa; jangan buat transaksi baru.');
      }else throw Error('Status belum dikenal. Hubungi Owner.');
    }catch(e){setRecoveryError(e instanceof Error?e.message:'Pemeriksaan gagal.');}
    finally{pending.current=false;setSaving(false);}
  }
  const judul = isOffer ? 'Buat Reservasi' : mode === 'booking' ? (offer ? 'Verifikasi Pembayaran' : 'Buat Reservasi') : 'Form Check-in Langsung';

  async function requestClose() {
    if (saving || pending.current || limitedQuote) return;
    if (directUncertain) { setError('Periksa hasil penyimpanan dengan data yang sama sebelum menutup formulir.'); return; }
    const dirty = name !== (offer?.guest_name ?? '') ||
      phone !== formatGuestWhatsAppInput(offer?.phone ?? '') ||
      address !== (offer?.address ?? '') || guestRequest.trim() !== '' || extraGuests !== '0' ||
      roomId !== (offer?.room_id ?? initialRoomId) ||
      packageId !== (offer?.package_id ?? '') ||
      scheduledDate !== (initialSlot?.date ?? '') ||
      scheduledTime !== (initialSlot?.time ?? '') ||
      methods.length !== 0 ||
      Object.values(nominal).some(value => Boolean(value) && value !== '0');
    if (!dirty || (await askConfirmation({ title: 'Perubahan Belum Disimpan', description: 'Perubahan belum disimpan. Yakin ingin menutup formulir?', cancelLabel: 'Lanjutkan Mengisi', confirmLabel: 'Ya, Keluar', danger: true })) !== null) onClose();
  }

  function kirimStruk() {
    const pesan = [
      'Baturaden 25 Homestay',
      `No. Transaksi: ${savedNumber}`,
      `Tamu: ${matchedGuest?.full_name ?? name.trim()}`,
      `Kamar: ${selectedRoom?.room_number ?? '-'}`,
      `Paket: ${selectedPackage?.name ?? '-'}`,
      `Total: ${rupiah(total)} (${methods.join(' + ')})`,
      'Terima kasih.',
    ].join('\n');
    openWhatsApp(phone, pesan);
  }

  if(mode==='check_in'&&!savedNumber&&(!recoveryChecked||recovery)&&!limitedQuote)return <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/75 p-4">
    <section role="dialog" aria-modal="true" aria-label="Pemeriksaan transaksi sebelumnya" className="w-full max-w-md rounded-xl border border-gold/30 bg-background p-5 space-y-3">
      <h2 className="font-semibold">Periksa Transaksi Sebelumnya</h2>
      <p className="text-sm">{recovery?'Ada konfirmasi durasi yang hasilnya belum pasti. Jangan ulang pembayaran sebelum server memastikan hasilnya.':'Memeriksa sesi dan status transaksi sebelumnya…'}</p>
      {recoveryError&&<p role="alert" className="text-sm text-destructive">{recoveryError}</p>}
      {recovery&&<Button type="button" disabled={saving} onClick={()=>void reconcileLimited()} className="w-full">Periksa Hasil Transaksi</Button>}
      <Button type="button" variant="outline" disabled={saving} onClick={onClose} className="w-full">Tutup</Button>
    </section>
  </div>;
  if (directReady === null || directReadError) return <div className="fixed inset-0 z-50 grid place-items-center bg-navy-deep/75 p-4"><section role="dialog" aria-modal="true" className="rounded-xl bg-background p-5 space-y-3"><p role="status">{directReadError ? 'Kesiapan Reservasi gagal diperiksa. Buka kembali formulir.' : 'Memeriksa kesiapan Reservasi…'}</p><Button type="button" onClick={onClose}>Tutup</Button></section></div>;
  if (directUncertain && directRequest.current) return <div className="fixed inset-0 z-50 grid place-items-center bg-navy-deep/75 p-4"><section role="dialog" aria-modal="true" aria-label="Periksa hasil Reservasi" className="w-full max-w-md rounded-xl bg-background p-5 space-y-3"><h2 className="font-semibold">Periksa Hasil Reservasi</h2><p>Jangan catat pembayaran baru. Sistem akan mengulang permintaan yang sama secara aman.</p>{error && <p role="alert">{error}</p>}<Button type="button" disabled={saving} onClick={() => { if (directRequest.current) void submitDirect(directRequest.current.payload); }}>{saving ? 'Memeriksa…' : 'Periksa Hasil Reservasi'}</Button></section></div>;
  if (savedNumber) return <CheckInBerhasil mode={mode === 'check_in' ? 'check_in' : 'booking'} transactionNumber={savedNumber} onClose={onClose} />;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/75 p-4 backdrop-blur-sm"
      onKeyDown={event => {
        if (event.key !== 'Escape' || saving || pending.current || limitedQuote || event.defaultPrevented) return;
        // Let a native select or an expanded autocomplete dismiss its own options first.
        const target = event.target;
        if (target instanceof HTMLElement && (
          target.tagName === 'SELECT' ||
          (target.getAttribute('role') === 'combobox' && target.getAttribute('aria-expanded') === 'true')
        )) return;
        event.preventDefault();
        event.stopPropagation();
        requestClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={judul}
        className={`max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-2xl border border-gold/20 bg-background p-5 shadow-lembut ${!savedNumber ? (isOffer || isDirect ? 'ci-reservation-compact' : mode === 'check_in' ? 'ci-checkin-compact' : '') : ''} ${savedNumber ? 'max-w-sm' : isOffer ? 'checkin-reference ci-uppercase ci-offer border-[#c7aa75] bg-[#fffaf0] text-[#2a2119] shadow-[0_24px_65px_rgba(15,12,9,0.3)]' : 'checkin-reference ci-uppercase'}`}
      >
        {!savedNumber ? <div className="ci-header">
          <div className="ci-header-top">
            <p>{isOffer || isDirect ? 'OPERASIONAL / PERMINTAAN RESERVASI' : 'OPERASIONAL / TRANSAKSI BARU'}</p>
            {mode === 'check_in' && dayModeReady && !offer && <span className="ci-header-season" data-season={dayMode}
              role="status" aria-label="Season berdasarkan tanggal check-in">
              {quotedSeason(scheduled ? quoteCheckInWib(scheduledDate, scheduledTime) : clockMs, selectedPackage?.name, dayMode) ?? dayMode.toUpperCase()}
            </span>}
          </div>
          <div className="ci-header-title"><h2>{isOffer || isDirect ? 'Buat Reservasi' : mode === 'booking' ? 'Reservasi' : 'Check-in Langsung'}</h2><span className="ci-header-id">{isOffer ? 'Belum mengunci kamar' : 'ID otomatis setelah disimpan'}</span></div>
        </div> : <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{savedNumber && mode === 'check_in' ? 'Check-in Berhasil' : judul}</h2>
          
        </div>}


        {savedNumber ? (
          <div>
            <p className="text-sm font-semibold">{mode === 'booking' ? 'Booking tersimpan' : 'Check-in tersimpan'}</p>
            <p className="mt-2 font-mono text-sm text-primary">{savedNumber}</p>
            {mode === 'check_in' ? (
              <>
                <p className="mt-3 text-xs text-muted-foreground">
                  {featureFlags.receipt58mm ? 'Cetak Struk membuka dialog cetak 58mm; hasil fisik perlu diperiksa pada printer. ' : 'Cetak struk 58mm belum diaktifkan. '}"Kirim Struk" membuka WhatsApp berisi ringkasan; pesan baru terkirim setelah Anda menekan kirim di WhatsApp.
                </p>
                <div className="mt-5 grid grid-cols-3 gap-2">
                  {featureFlags.receipt58mm ? <ReceiptTransactionButton transactionNumber={savedNumber} /> : (
                    <Button type="button" variant="outline" disabled title="Fitur struk 58mm belum diaktifkan">
                      <Printer className="size-4" />Cetak Struk
                    </Button>
                  )}
                  <Button type="button" variant="outline" onClick={kirimStruk}>
                    <Send className="size-4" />Kirim Struk
                  </Button>
                  <Button type="button" onClick={onClose}>Tutup</Button>
                </div>
              </>
            ) : (
              <Button type="button" className="mt-5" onClick={onClose}>Selesai</Button>
            )}
          </div>
        ) : (
          <form onSubmit={save} className="ci-form">
            <div className="ci-grid">
              <section className="ci-pane"><h3><UserRound />Identitas Tamu</h3><div className="ci-fields">
                <div className="relative z-20" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setSearchFocus(null); }}>
                  <Bidang label="No. WhatsApp"><input required type="tel" inputMode="tel" maxLength={32} value={phone}
                    {...lookupAttributes('phone')}
                    readOnly={Boolean(offer)} onFocus={() => focusGuest('phone')} onKeyDown={navigateGuests}
                    onChange={event => {
                      const nextPhone = formatGuestWhatsAppInput(event.target.value);
                      if (matchedGuest && canonicalIndonesianWhatsApp(nextPhone) !== canonicalIndonesianWhatsApp(matchedGuest.phone)) {
                        filledGuestRef.current = null; setName(''); setAddress(''); setAddressEdited(false);
                      }
                      setPhone(nextPhone); setError(''); focusGuest('phone');
                    }} onBlur={() => setPhone(current => formatGuestWhatsAppInput(current))} className={fieldClass}
                    placeholder="Ketik sebagian nomor untuk mencari tamu" /></Bidang>
                  {searchFocus === 'phone' && <Saran id={guestLookupId + '-phone'} items={suggestions} active={suggestionIndex} onPick={pilihTamu} />}
                </div>
                <div className="relative z-10" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setSearchFocus(null); }}>
                  <Bidang label="Nama Lengkap"><input required maxLength={100} value={matchedGuest?.full_name ?? name}
                    {...lookupAttributes('name')}
                    readOnly={Boolean(offer || matchedGuest)} onFocus={() => focusGuest('name')} onKeyDown={navigateGuests}
                    onChange={event => { setName(event.target.value); setError(''); focusGuest('name'); }} className={fieldClass}
                    placeholder="Ketik sebagian nama untuk mencari tamu" /></Bidang>
                  {searchFocus === 'name' && <Saran id={guestLookupId + '-name'} items={suggestions} active={suggestionIndex} onPick={pilihTamu} />}
                </div>
                <Bidang label="Alamat">
                  <KelurahanAddressInput value={address} readOnly={Boolean(offer)}
                    className={fieldClass}
                    onChange={next=>{setAddress(next);setAddressEdited(true);setError('');}}/>
                </Bidang>
                <Bidang label="Jumlah Tamu"><div className={readClass}>{jumlahTamu}</div></Bidang>
                <Bidang label="Catatan"><div className="ci-guest-history-note" aria-readonly="true"
                  role="status" title={noteText}>{noteText}</div></Bidang>
                {(isOffer || isDirect) && <Bidang label="Permintaan"><textarea aria-label="Permintaan Tamu" maxLength={100} rows={2} value={guestRequest} onChange={event=>{setGuestRequest(event.target.value);setError('');}} className={fieldClass} placeholder="Permintaan tamu (opsional)" /></Bidang>}
              </div>{matchedGuest && <p className="ci-notice">Tamu terdaftar: <strong>{matchedGuest.full_name}</strong> . Perubahan alamat akan tersimpan saat formulir berhasil disimpan.</p>}</section>
              <section className="ci-pane"><h3><BedDouble />Rincian Menginap</h3><div className="ci-fields">
                {scheduled && <>
                  <Bidang label="Tanggal Check-in"><PremiumDateTime aria-label="Tanggal Check-in" required type="date" readOnly={Boolean(offer)}
                    value={scheduledDate} onChange={event=>{setError('');setDayModeDate('');setScheduledDate(event.target.value);}} className={fieldClass}/></Bidang>
                  <Bidang label="Jam Check-in"><PremiumDateTime aria-label="Jam Check-in" required type="time" readOnly={Boolean(offer)}
                    value={scheduledTime} onChange={event=>{setScheduledTime(event.target.value);setError('');}} className={fieldClass}/></Bidang>
                </>}
                <Bidang label="Tipe Kamar"><PremiumSelect aria-label="Tipe Kamar" required disabled={Boolean(offer)||!dayModeReady||slotStartMs===null}
                  value={activeTypeId} onChange={event=>{setTypeChoice(event.target.value);handleRoomChange('');}}
                  data-placeholder={!activeTypeId} className={`${fieldClass} ci-operational-select`}>
                  <option value="" disabled hidden>Pilih kamar tersedia</option>
                  {typesWithRooms.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
                </PremiumSelect></Bidang>
                <Bidang label="No. Kamar"><PremiumSelect aria-label="No. Kamar" required disabled={!activeTypeId||Boolean(offer)}
                  value={roomId} onChange={event=>handleRoomChange(event.target.value)}
                  data-placeholder={!roomId} className={`${fieldClass} ci-operational-select`}>
                  <option value="" disabled hidden>Pilih nomor kamar tersedia</option>
                  {roomsOfType.map(room=><option key={room.id} value={room.id}>Kamar {room.room_number}{recommendedRoom?.room.id===room.id ? (recommendedRoom.limited ? ' · Rekomendasi (waktu terbatas)' : packageId ? ' · Rekomendasi' : ' · Rekomendasi sementara') : ''}</option>)}
                </PremiumSelect></Bidang>
                <Bidang label="Pilih Paket"><PremiumSelect aria-label="Pilih Paket" required disabled={!selectedRoomType?.pricing_group||Boolean(offer)||!dayModeReady||slotStartMs===null}
                  value={packageId} onChange={event=>handlePackageChange(event.target.value)}
                  data-placeholder={!packageId} className={`${fieldClass} ci-operational-select`}>
                  <option value="" disabled hidden>Pilih paket sesuai waktu</option>
                  {paketUrut.map(pack=><option key={pack.id} value={pack.id}>{pack.name}</option>)}
                </PremiumSelect></Bidang>
                {(isOffer || isDirect || offer) && <Bidang label={offer ? "Jadwal Check-out" : "Estimasi Check-out"}><div className={readClass} aria-readonly="true" aria-live="polite">
                  {typeof reservationCheckout === 'number' && Number.isFinite(reservationCheckout) ? offerWib.format(new Date(reservationCheckout)) + ' WIB' : '—'}
                </div></Bidang>}
                <Bidang label="Harga Kamar"><div className={readClass} aria-readonly="true">
                  {selectedPrice>0&&!selectedRoomUnavailable&&!selectedPackageUnavailable?rupiah(selectedPrice):'—'}
                  {!offer && quotedSeason(scheduled ? quoteCheckInWib(scheduledDate, scheduledTime) : clockMs, selectedPackage?.name, dayMode) === NEW_YEAR_SEASON && <span className="ml-2 text-xs font-medium">{NEW_YEAR_SEASON}</span>}
                </div></Bidang>
                {(mode==='check_in'||isDirect)&&<Bidang label="Tamu Tambahan">
                  <div className="ci-extra-guest-input">
                    <input type="number" min={0} max={18} step={1} value={extraGuests}
                      aria-label="Jumlah tamu tambahan" aria-describedby="tarif-tamu-tambahan"
                      onChange={event=>setExtraGuests(event.target.value)}
                      onFocus={event=>event.currentTarget.select()} className={fieldClass}/>
                    <span id="tarif-tamu-tambahan" className="ci-extra-guest-unit">Rp. 50.000/Orang</span>
                  </div>
                </Bidang>}
              </div>
              {recommendedRoom && !packageId && <p role="status" className="ci-notice">Rekomendasi sementara; pilih paket untuk memeriksa durasi menginap.</p>}
              {walkinPreview?.kind==='limited'&&<p role="status" className="ci-notice">Kamar memiliki Booking berikutnya. Durasi tersedia sekitar {Math.floor((walkinPreview.window.endMs-walkinPreview.window.startMs)/60000)} menit. Batas Check-out dan harga akan diverifikasi sebelum persetujuan tamu.</p>}
              {dayModeReady&&slotStartMs!==null&&availableRooms.length===0&&!offer&&
                <p role="status" className="ci-notice">Tidak ada kamar dan paket yang cocok pada waktu ini.
                  Ubah tanggal/jam, atau periksa status kamar terlebih dahulu.</p>}
              {(selectedRoomUnavailable||selectedPackageUnavailable)&&
                <p role="alert" className="ci-notice text-destructive">
                  Kamar atau paket tidak lagi tersedia untuk waktu ini. Silakan pilih ulang.</p>}
              </section>
              {!isOffer && <><section className="ci-pane"><h3><CreditCard />Pembayaran</h3><p className="ci-method-label">Metode Pembayaran (maks. {featureFlags.combinedPayment && !offer ? '2' : '1'})</p><div className="ci-methods">{(['Cash', 'QRIS', 'Transfer'] as MetodePembayaran[]).map(m => <Button key={m} type="button" variant="outline" aria-pressed={methods.includes(m)} disabled={!methods.includes(m) && methods.length >= 2} onClick={() => toggleMethod(m)}>{m.toUpperCase()}</Button>)}</div>{methods.length === 0 && <p className="ci-notice">Pilih metode pembayaran sesuai transaksi nyata.</p>}<div className="ci-fields">{methods.map(m => <Bidang key={m} label={`Nominal ${m.toUpperCase()}${mode === 'booking' && minimumDp !== null && m === methods[0] ? ` (DP min. ${rupiah(minimumDp)})` : ''}`}><RupiahInput required min={0} max={total > 0 ? total : undefined} value={nominal[m] ?? '0'} readOnly={mode === 'check_in' && methods.length === 1} onChange={value => { if (offer && value !== (nominal[m] ?? '0')) setPaymentVerified(false); setNominal(n => ({ ...n, [m]: value })); }} onFocus={event => event.currentTarget.select()} className={fieldClass} /></Bidang>)}</div>{methods.length > 1 && <p className="ci-notice">{featureFlags.combinedPayment ? 'Dua metode dicatat dalam satu transaksi dengan riwayat pembayaran masing-masing.' : 'Pembayaran gabungan belum diaktifkan.'}</p>}</section>
              <section className="ci-pane"><h3><FileText />Ringkasan Pembayaran</h3><div className="ci-summary"><Baris k="Harga kamar" v={rupiah(selectedPrice)} /><Baris k={`Tamu tambahan (${extra.tambahan} × ${rupiah(extra.tarif)})`} v={rupiah(extra.total)} /><div className="ci-total"><span>Total Tagihan</span><span>{rupiah(total)}</span></div>{methods.map(m => <Baris key={m} k={`Dibayar ${m.toUpperCase()}`} v={rupiah(Math.max(0, Number(nominal[m]) || 0))} />)}<div className="ci-balance"><span>Sisa Tagihan</span><span>{rupiah(Math.max(0, total - paymentTotal))}</span></div>{isDirect && paymentTotal > 0 && paymentTotal <= total && <Baris k="Status Pembayaran" v={paymentTotal === total ? 'LUNAS' : 'DP'} />}</div>{mode === 'booking' && minimumDp !== null && <p className="ci-notice">Minimum DP {(isDirect ? quoteDp.setting : setting)?.minimum_dp_mode === 'PERCENTAGE' ? `${Number((isDirect ? quoteDp.setting : setting)?.minimum_dp_value)}%` : 'Owner'}: {rupiah(minimumDp)}</p>}{extra.tambahan > 0 && !extraGuestOn && <p className="ci-notice text-destructive">Biaya tamu tambahan belum dapat disimpan sistem, menunggu persetujuan Owner.</p>}</section></>}
            </div>
            {offer && <label className="ci-notice flex items-center gap-2">
              <input type="checkbox" checked={paymentVerified} onChange={event => setPaymentVerified(event.target.checked)} />
              Saya sudah memverifikasi pembayaran yang benar-benar diterima.
            </label>}
            {isOffer && (
              <section className="ci-pane ci-reservation-summary" aria-labelledby="judul-ringkasan-reservasi">
                <h3 id="judul-ringkasan-reservasi"><FileText />Ringkasan Reservasi</h3>
                <div className="ci-reservation-values">
                  <div className="ci-reservation-value">
                    <span className="ci-reservation-label">Total Tagihan</span>
                    <strong className="ci-reservation-amount tabular-nums">{quoteDayReady && selectedPrice > 0 ? rupiah(total) : '—'}</strong>
                  </div>
                  <div className="ci-reservation-value">
                    <span className="ci-reservation-label">Minimum DP</span>
                    <strong className="ci-reservation-amount tabular-nums">{quoteDayReady && selectedPrice > 0 && quoteMinimumDp !== null ? rupiah(Math.ceil(quoteMinimumDp)) : '—'}</strong>
                  </div>
                </div>
                <p className="ci-reservation-note">Nilai mengikuti tarif dan minimum DP resmi. Jadwal Check-out di atas merupakan estimasi sesuai paket. Reservasi belum mengunci kamar hingga pembayaran diverifikasi.</p>
              </section>
            )}
            {showQuote && !isOffer && !isDirect && !saving && <BookingQuote
              key={JSON.stringify([quoteDraft, roomId, packageId, quoteDayReady, quoteLoading, quoteLoadError])}
              draft={quoteDraft}
              dayReady={quoteDayReady}
              loading={quoteLoading}
              loadError={quoteLoadError}
            />}
            {!isOffer && isTraining && <p className="ci-notice">Training {trainingStatus === 'ACTIVE' ? 'aktif' : 'menunggu validasi'}: transaksi memakai sesi kas Owner/Supervisor yang ditugaskan.</p>}
            {!isOffer && selectedPrice > 0 && <p className="ci-notice">{activeSession ? 'Sesi kas aktif terhubung otomatis ke pembayaran.' : needsAssistedContext ? 'Sesi bantuan belum ditentukan. Buka halaman Keuangan untuk memilih konteks sesi aktif.' : 'Belum ada sesi kas aktif. Buka sesi sebelum mencatat pembayaran.'}</p>}
            {error && <p role="alert" className="ci-notice text-destructive">{error}</p>}
            <footer className="ci-footer"><p className="ci-reminder"><Info />{isOffer ? 'Kirim rincian harga dan lampiran QRIS resmi secara manual. Nomor TRX belum diterbitkan.' : isDirect ? 'Pastikan pembayaran sudah benar-benar diterima dan data menginap sesuai.' : 'Pastikan paket yang dipilih telah sesuai dengan waktu yang dibutuhkan'}</p><div className={isOffer ? 'ci-footer-actions max-w-full flex-wrap' : 'ci-footer-actions'}><Button type="button" variant="outline" disabled={saving} onClick={requestClose}>Batal</Button><Button type="submit" disabled={saving || (isDirect ? quoteLoading || quoteMinimumDp === null || transactions.loading || sessionLoading : isOffer ? quoteLoading : dataLoading) || !dayModeReady ||
              slotStartMs===null || selectedRoomUnavailable || selectedPackageUnavailable ||
              (!isOffer && methods.length === 0) ||
              (Boolean(offer) && !paymentVerified) ||
              (!offer && !paketUrut.some(pack=>pack.id===packageId))}>{saving ? 'Menyimpan…' : isOffer ? 'Simpan Reservasi' : offer ? 'Verifikasi Pembayaran & Terbitkan TRX' : mode === 'booking' ? 'Simpan Reservasi' : 'Check-in'}</Button></div></footer>
          </form>
        )}
      </div>
      {limitedQuote&&<LimitedWalkInConsent quote={limitedQuote} busy={saving} error={limitedError} canCancel={!limitedUncertain} onCancel={()=>{if(!pending.current&&!limitedUncertain){limitedPayload.current=null;setLimitedQuote(null);setLimitedError('');}}} onConfirm={q=>void confirmLimited(q)} onReconcile={recovery?()=>void reconcileLimited():undefined} recoveryError={recoveryError}/>}
    </div>
  );
}

function Saran({ id, items, active, onPick }: { id: string; items: GuestSearchRow[]; active: number; onPick: (guest: GuestSearchRow) => void }) {
  if (!items.length) return null;
  return (
    <ul id={id} role="listbox" aria-label="Saran tamu" className="absolute left-0 right-0 top-full z-10 mt-1 max-h-52 overflow-y-auto rounded-xl border border-gold/25 bg-[var(--success-paper)] text-[var(--premium-ink)] shadow-lembut">
      {items.map((g, index) => (
        <li key={g.id} role="presentation">
          <button
            type="button"
            role="option"
            id={id + '-' + index}
            aria-selected={index === active}
            tabIndex={-1}
            onPointerDown={event => event.preventDefault()}
            onClick={() => onPick(g)}
            className={'flex w-full justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-[var(--premium-highlight)]' +
              (index === active ? ' bg-[var(--premium-highlight)]' : '')}
          >
            <span className="truncate font-semibold">{g.full_name}</span>
            <span className="font-mono text-xs text-muted-foreground">{g.phone}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Baris({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between"><span className="text-muted-foreground">{k}</span><span>{v}</span></div>;
}
