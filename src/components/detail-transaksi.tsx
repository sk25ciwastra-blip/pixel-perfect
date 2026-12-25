import { readReservationGuestRequest } from '@/lib/reservation-offers';
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listReceiptPaymentGroups } from '@/lib/receipt-payment-groups.functions';
import {
  UserRound, NotebookPen, BedDouble, DoorOpen, CalendarDays, ReceiptText,
  CircleDollarSign, History, CreditCard, Flag, Download, ChevronDown, Printer, X, Clock, SquarePlus, AlertTriangle, RefreshCw, type LucideIcon,
} from 'lucide-react';
import { HeaderDetail, BagianDetail, NilaiDetail, kelasPopupDetail } from '@/components/detail-premium';
import { TombolHapusDemo } from '@/components/hapus-data-demo';
import '@/components/operasional-krem.css';
import '@/components/detail-transaksi.css';
import { IkonWhatsApp } from '@/components/ikon-whatsapp';
import { bolehHubungiTamu } from '@/lib/aksi-operasional';
import { openWhatsApp, contextualTransactionDraft } from '@/lib/whatsapp';
import { usePeran } from '@/lib/peran';
import { usePaymentConfirmation } from '@/lib/use-payment-confirmation';
import { AksiPdfStruk } from '@/components/konfirmasi-pembayaran';
import { useTable } from '@/lib/data-live';
import { rupiah } from '@/lib/data-contoh';
import { waktuWib, jejakWib, tanggalHariWib, jamWib } from '@/lib/waktu-transaksi';
import { ReceiptTransactionButton, ReceiptPrinterTestButton, ReceiptPrintButton } from '@/components/receipt-actions';
import { Pos58DemoDownload } from '@/components/pos58-demo-download';
import { featureFlags } from '@/lib/feature-flags';
import { batasCheckoutTransaksi } from '@/lib/transaction-checkout-deadline';
import { TambahTamuAction } from '@/components/tambah-tamu-action';
import { hitungRincianTransaksi, detailChargeLabel, durasiLewatBatas, type DetailChargeKind } from '@/lib/detail-transaksi-finance';

type DetailTransaksiProps = {
  transactionId: string;
  onClose: () => void;
  onDeleted?: () => void;
  mode?: 'full' | 'housekeeping' | 'read-only';
};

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

const labelStatusTransaksi: Record<string, string> = {
  booking: 'Booking',
  check_in: 'Check-in',
  check_out: 'Selesai',
  cancelled: 'Dibatalkan',
};

const labelJenisPembayaran: Record<string, string> = {
  dp: 'DOWN PAYMENT (DP)',
  payment: 'FINAL PAYMENT',
};

function Panel({ judul, ikon: Ikon, isi, children }: { judul: string; ikon: LucideIcon; isi?: boolean; children: ReactNode }) {
  return <section className={`dtx-panel${isi ? ' dtx-isi-penuh' : ''}`}><h3><Ikon /><span>{judul}</span></h3>{children}</section>;
}

function Baris({ label, children }: { label: string; children: ReactNode }) {
  return <div className="dtx-baris"><span>{label}</span><span>:</span><span>{children}</span></div>;
}

function WaktuMenginap({ value }: { value: string | null }) {
  if (!value) return <>—</>;
  const tanggal = new Date(value);
  if (Number.isNaN(tanggal.getTime())) return <>—</>;
  return <span className="dtx-waktu-menginap">
    <strong><CalendarDays />{tanggal.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}</strong>
    <span><Clock />{tanggal.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false })} WIB</span>
  </span>;
}

export function DetailTransaksi({
  transactionId,
  onClose,
  onDeleted,
  mode = 'full',
}: DetailTransaksiProps) {
  const { posisiKode } = usePeran();
  const transactions = useTable('transactions', true, { column: 'id', value: transactionId });
  const restricted = mode === 'housekeeping';
  // Inspector remains read-only even if another page forgets the mode prop.
  const viewOnly = mode === 'read-only' || posisiKode === 'inspector';
  const transaction = transactions.rows.find(item => item.id === transactionId);
  const guestRequestQuery = useQuery({ queryKey: ['reservation-guest-request', transactionId], queryFn: () => readReservationGuestRequest({ _transaction_id: transactionId }), enabled: !restricted && !!transaction && transaction.status === 'booking' });
  const payments = useTable('payments', !restricted, { column: 'transaction_id', value: transactionId });
  const chargeEvents = useTable('finance_charge_events', !restricted, { column: 'transaction_id', value: transactionId });
  const guests = useTable('guests', !restricted && !!transaction?.guest_id, { column: 'id', value: transaction?.guest_id ?? '' });
  const rooms = useTable('rooms');
  const roomTypes = useTable('room_types');
  const packages = useTable('packages');
  const employees = useTable('employees', !restricted);
  const housekeepingHistory = useTable('housekeeping_history', restricted);
  const konfirmasi = usePaymentConfirmation();
  const notes = useTable('guest_notes', !restricted && !!transaction?.guest_id, { column: 'guest_id', value: transaction?.guest_id ?? '' });
  const logs = useTable('activity_logs', !restricted, { column: 'entity_id', value: transactionId });
  const [lihatCatatan, setLihatCatatan] = useState(false);
  const [bukaPdf, setBukaPdf] = useState(false);
  const paymentIdsForGroups=payments.rows.filter(p=>p.transaction_id===transactionId).map(p=>p.id).sort();
  const groupQuery=useQuery({
    queryKey:['receipt-payment-groups',transactionId,paymentIdsForGroups.join(',')],
    enabled:!restricted&&!payments.loading&&!payments.error&&paymentIdsForGroups.length>0,
    queryFn:()=>listReceiptPaymentGroups({data:{paymentIds:paymentIdsForGroups}}),
    retry:false,
  });
  const [historyBusy,setHistoryBusy]=useState('');
  const [historyNotice,setHistoryNotice]=useState('');
  async function downloadHistory(paymentId:string,paymentIds:string[],stay?:{number:string;batch:Parameters<typeof import('@/lib/stay-actions-proof').downloadStayActionsProof>[2]}){
    if(historyBusy||restricted||viewOnly||!konfirmasi.pdfAvailable)return;
    setHistoryBusy(paymentId);setHistoryNotice('');
    try{
      if(stay){const {downloadStayActionsProof}=await import('@/lib/stay-actions-proof');await downloadStayActionsProof(transactionId,stay.number,stay.batch);}
      else await konfirmasi.downloadPayment(transactionId,paymentIds);
      setHistoryNotice('PDF pembayaran terpilih disiapkan. Periksa unduhan.');}
    catch(error){setHistoryNotice(error instanceof Error?error.message:'Bukti pembayaran belum tersedia.');}
    finally{setHistoryBusy('');}
  }

  // Warm only public logo/font assets when an authorized operator opens
  // Detail Transaksi. No guest/payment data or generated PDF is prefetched.
  // A failed prefetch is best-effort: the normal download path retries.
  useEffect(() => {
    if (restricted || viewOnly || !konfirmasi.pdfAvailable || !transaction) return;
    void import('@/lib/payment-confirmation-assets')
      .then(({ loadConfirmationPdfAssets }) => loadConfirmationPdfAssets())
      .catch(() => {});
  }, [restricted, viewOnly, konfirmasi.pdfAvailable, Boolean(transaction)]);

  if (!transaction) {
    return null;
  }

  const guest = guests.rows.find(
    (item) => item.id === transaction.guest_id,
  );

  const room = rooms.rows.find(
    (item) => item.id === transaction.room_id,
  );

  if (restricted) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-navy-deep/75 backdrop-blur-sm p-4">
        <div role="dialog" aria-modal="true" aria-label="Riwayat housekeeping" className={kelasPopupDetail}>
          <HeaderDetail title="Riwayat Housekeeping" nomor={transaction.transaction_number} onClose={onClose} panorama />
          <div className="space-y-3 p-4 sm:p-5">
            <BagianDetail title="Informasi kamar" icon={BedDouble}><div className="grid gap-3 sm:grid-cols-2">
              <NilaiDetail label="Kamar" icon={BedDouble}>{room?.room_number ?? '—'}</NilaiDetail>
              <NilaiDetail label="Status kamar" icon={ReceiptText}>{room?.status ?? '—'}</NilaiDetail>
              <NilaiDetail label="Check-out" icon={CalendarDays}>{waktuWib(transaction.checked_out_at)}</NilaiDetail>
              <NilaiDetail label="Catatan kamar" icon={NotebookPen}>{room?.notes || 'Tidak ada catatan.'}</NilaiDetail>
            </div></BagianDetail>
            <BagianDetail title="Riwayat pekerjaan" icon={History}>
              <div className="space-y-2">{housekeepingHistory.rows
                .filter(item => item.room_id === transaction.room_id && (!item.transaction_id || item.transaction_id === transaction.id))
                .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                .map(item => <div key={item.id} className="rounded-lg border border-gold/15 bg-background/60 p-3">
                  <p className="font-semibold text-gold-light">{item.action === 'start_cleaning' ? 'Mulai dibersihkan' : item.action === 'finish_cleaning' ? 'Selesai dibersihkan' : 'Override menjadi siap'}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{item.performed_by_name} · {new Date(item.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}</p>
                  {item.note && <p className="mt-2 break-words">{item.note}</p>}
                </div>)}</div>
            </BagianDetail>
          </div>
        </div>
      </div>
    );
  }

  const roomType = roomTypes.rows.find(
    (item) => item.id === room?.room_type_id,
  );

  const packageItem = packages.rows.find(
    (item) => item.id === transaction.package_id,
  );

  const creator = employees.rows.find(
    (item) => item.user_id === transaction.created_by,
  );

  const chargeById = new Map(chargeEvents.rows.map(event => [event.id, event]));
  const transactionCharges = chargeEvents.rows
    .filter(event => event.transaction_id === transaction.id)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id));
  const transactionPayments = payments.rows
    .filter(item => item.transaction_id === transaction.id)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id));
  const paymentGroups=(groupQuery.data??[]).map(g=>{
    const anchor=transactionPayments.find(p=>p.id===g.anchor);
    const parts=g.paymentIds.map(id=>transactionPayments.find(p=>p.id===id));
    return anchor&&parts.every(p=>!!p) ? {anchor,parts:parts.map(p=>p!),ids:g.paymentIds,stay:g.stay,total:parts.reduce((sum,p)=>sum+Number(p!.amount),0)} : null;
  }).filter(g=>g!==null);
  const groupsReady=transactionPayments.length===0 || (!groupQuery.isError && paymentGroups.reduce((sum,g)=>sum+g.parts.length,0)===transactionPayments.length);
  const jumlahMetodePembayaran = new Set(transactionPayments.map(item => item.method)).size;
  const uangMuka = transactionPayments
    .filter(item => item.kind === 'dp')
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const rincian = hitungRincianTransaksi({
    priceSnapshot: transaction.price_snapshot,
    extraGuestCharge: transaction.extra_guest_charge,
    chargeEvents: transactionCharges,
    payments: transactionPayments,
  });
  const financeLoading = payments.loading || chargeEvents.loading;
  const financeError = payments.error || chargeEvents.error;
  const financeVerified = !financeLoading && !financeError && rincian.valid;
  const uangTerlihat = (amount: number | null) =>
    financeVerified && amount !== null ? rupiah(amount) : financeLoading ? 'Memuat…' : 'Belum terverifikasi';
  const extendEvents = transactionCharges.filter(event => event.kind === 'extend');
  const overtimeEvents = transactionCharges.filter(event => event.kind === 'overtime');
  const lastExtend = extendEvents.at(-1);
  const lastOvertime = overtimeEvents.at(-1);
  const waktuMelewatiBatas = durasiLewatBatas(
    batasCheckoutTransaksi(transaction, packages.rows.find(item => item.id === transaction.package_id)?.time_mode),
    transaction.checked_out_at,
  );
  const catatan = [...notes.rows].sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime());
  const bolehHubungi = !viewOnly && bolehHubungiTamu(posisiKode, guest?.phone);
  const namaPegawai = (uid: string | null | undefined) => employees.rows.find(item => item.user_id === uid)?.name;
  const viaBooking = !!transaction.scheduled_check_in;
  // The check-in RPC persists the official Walk-in deadline in ends_at, not
  // scheduled_check_out (which is deliberately null on Walk-in rows).
  const batasSewaResmi = batasCheckoutTransaksi(transaction, packageItem?.time_mode);
  const logCheckout = logs.rows.find(item => item.action === 'check_out');

  type Peristiwa = { key: string; waktu: string | null; judul: string; ikon: LucideIcon; nada?: 'hijau' | 'abu' | undefined; metode?: string | undefined; jumlah?: number | undefined; oleh?: string | undefined; ket?: string | undefined };
  const peristiwa: Peristiwa[] = ([
    { key: 'buat', waktu: transaction.created_at, judul: viaBooking ? 'RESERVASI' : 'Transaksi dibuat', ikon: CalendarDays, oleh: creator?.name },
    ...transactionCharges.map(event => ({
      key: `charge-${event.id}`, waktu: event.created_at,
      judul: `TAGIHAN ${detailChargeLabel[event.kind as DetailChargeKind] ?? 'BIAYA TAMBAHAN'}`,
      ikon: event.kind === 'overtime' ? Clock : SquarePlus,
      oleh: namaPegawai(event.processed_by),
      ket: `Biaya resmi ${rupiah(Number(event.amount))} · bukan pembayaran kedua`,
    })),
    ...paymentGroups.map((group, index) => {
      const p=group.anchor;
      const chargeKind = p.charge_event_id ? chargeById.get(p.charge_event_id)?.kind : undefined;
      return {
        key: p.id, waktu: p.created_at,
        judul: group.stay ? 'PEMBAYARAN TINDAKAN MENGINAP' : chargeKind ? `PEMBAYARAN ${chargeKind === 'extra_guest' ? 'EXTRAGUEST' : detailChargeLabel[chargeKind as DetailChargeKind] ?? 'BIAYA TAMBAHAN'}` :
          p.kind === 'dp' ? 'DOWN PAYMENT (DP)' :
          paymentGroups.length > 1 ? `PEMBAYARAN ${index + 1}` : labelJenisPembayaran[p.kind] ?? p.kind,
        ikon: CreditCard, metode: [...new Set(group.parts.map(part=>part.method.toUpperCase()))].join(' + '), jumlah: group.total, oleh: namaPegawai(p.recorded_by),
      };
    }),
    ...logs.rows.filter(entry => entry.action === 'owner_booking_completed_historically').map(entry => ({
      key: entry.id, waktu: entry.created_at, judul: 'REKONSILIASI HISTORIS OWNER',
      ikon: History, oleh: namaPegawai(entry.user_id), ket: 'Check-in/Check-out aktual diverifikasi Owner; arsip dan catatan kas dipertahankan.',
    })),
    ...logs.rows.filter(entry => entry.action === 'extra_guests_added').map(entry => ({
      key: entry.id, waktu: entry.created_at, judul: 'TAMU DITAMBAHKAN',
      ikon: SquarePlus, oleh: namaPegawai(entry.user_id), ket: entry.description,
    })),
    ...(transaction.started_at ? [{ key: 'in', waktu: transaction.started_at, judul: 'CHECK-IN', ikon: DoorOpen, nada: 'hijau' as const, oleh: viaBooking ? undefined : creator?.name }] : []),
  ] as Peristiwa[]).sort((a, b) => new Date(a.waktu ?? 0).getTime() - new Date(b.waktu ?? 0).getTime());
  if (transaction.status !== 'cancelled') peristiwa.push(transaction.checked_out_at
    ? { key: 'out', waktu: transaction.checked_out_at, judul: 'CHECK-OUT', ikon: Flag, oleh: namaPegawai(logCheckout?.user_id) }
    : { key: 'out', waktu: null, judul: 'CHECK-OUT', ikon: Flag, nada: 'abu', ket: 'Belum dilakukan' });

  const status = transaction.status === 'booking' ? 'Menunggu Check-in' : labelStatusTransaksi[transaction.status] ?? transaction.status;
  const hargaDasar = rincian.base;
  const total = rincian.billed;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-navy-deep/75 backdrop-blur-sm p-3 sm:p-4">
      <div role="dialog" aria-modal="true" aria-label="Detail transaksi" className="operasional-krem dtx">
        <header className="dtx-kepala">
          <div className="min-w-0">
            <p className="dtx-jejak">TRANSAKSI / ARSIP OPERASIONAL</p>
            <div className="dtx-judul"><h2>Detail Transaksi</h2><span className="dtx-nomor">{transaction.transaction_number}</span></div>
          </div>
          <div className="dtx-meta">
            <span className={`dtx-status dtx-status-${transaction.status}`}>{status.toUpperCase()}</span>
            <p>Dibuat pada : {jejakWib(transaction.created_at)}</p>
          </div>
        </header>

        <div className="dtx-isi">
          <div className="dtx-grid">
            <div className="dtx-kolom">
              <Panel judul="Identitas Tamu" ikon={UserRound}>
                <Baris label="Nama">{guest?.full_name ?? 'Tamu'}</Baris>
                <Baris label="No. HP"><span className="dtx-hp"><span>{guest?.phone ?? '—'}</span><button type="button" className="dtx-hubungi" disabled={!bolehHubungi} aria-label="Hubungi tamu via WhatsApp" title={guest?.phone ? 'Hubungi tamu via WhatsApp' : 'Nomor WhatsApp belum lengkap'} onClick={() => guest?.phone && openWhatsApp(guest.phone, contextualTransactionDraft(transaction, guest.full_name, room?.room_number))}><IkonWhatsApp />Hubungi</button></span></Baris>
                <Baris label="Alamat">{guest?.address || '—'}</Baris>
                {transaction.status === "booking" && <Baris label="Permintaan Tamu"><span className="whitespace-pre-wrap break-words">{guestRequestQuery.isError ? "Gagal memuat permintaan" : guestRequestQuery.isLoading ? "Memuat..." : guestRequestQuery.data || "—"}</span></Baris>}
              </Panel>

              <Panel judul="Rincian Menginap" ikon={BedDouble} isi>
                <div className="dtx-menginap">
                    <Baris label="No. Kamar">{room?.room_number ?? '—'}</Baris>
                    <Baris label="Kode Paket">{kodePaket(packageItem?.name)}</Baris>
                    <Baris label="Tipe Kamar">{roomType?.name?.toUpperCase() ?? '—'}</Baris>
                    <Baris label="Jenis Transaksi"><span className={`dtx-jenis ${viaBooking ? 'dtx-jenis-booking' : 'dtx-jenis-langsung'}`}>{viaBooking ? 'BOOKING' : 'WALK-IN'}</span></Baris>
                    <Baris label="Jumlah Tamu">{transaction.guest_count} orang</Baris>
                    <Baris label="Tamu Tambahan">{transaction.extra_guest_count} orang</Baris>
                    {viaBooking && <Baris label="Jadwal Check-in"><WaktuMenginap value={transaction.scheduled_check_in} /></Baris>}
                    <Baris label="Check-in Aktual"><WaktuMenginap value={transaction.started_at} /></Baris>
                    <Baris label="Batas Sewa"><WaktuMenginap value={batasSewaResmi} /></Baris>
                    <Baris label="Check-out Aktual">{transaction.checked_out_at
                      ? <WaktuMenginap value={transaction.checked_out_at} />
                      : <span className="text-muted-foreground">Belum dilakukan</span>}</Baris>
                </div>
                <div className="dtx-dua dtx-ekstra">
                  <div className="dtx-kotak">
                    <h4><SquarePlus />EXTEND</h4>
                    {!financeVerified
                      ? <p className="dtx-kotak-kosong">{financeLoading ? 'Memuat Extend…' : 'Belum dapat diverifikasi'}</p>
                      : extendEvents.length === 0
                        ? <p className="dtx-kotak-kosong">Tidak ada Extend tercatat.</p>
                        : <>
                            <Baris label="Jumlah Extend">{extendEvents.length} tindakan</Baris>
                            <Baris label="Biaya Extend"><strong>{rupiah(rincian.amounts.extend)}</strong></Baris>
                            <Baris label="Batas akhir"><span>{batasSewaResmi ? waktuWib(batasSewaResmi) : 'Tidak tersedia'}</span></Baris>
                            <Baris label="Terakhir oleh">{namaPegawai(lastExtend?.processed_by) ?? 'Petugas tidak tercatat'}</Baris>
                          </>}
                  </div>
                  <div className="dtx-kotak">
                    <h4><Clock />OVERTIME</h4>
                    {!financeVerified
                      ? <p className="dtx-kotak-kosong">{financeLoading ? 'Memuat Overtime…' : 'Belum dapat diverifikasi'}</p>
                      : overtimeEvents.length === 0
                        ? <p className="dtx-kotak-kosong">Tidak ada Overtime tercatat.</p>
                        : <>
                            <Baris label="Jumlah">{overtimeEvents.length} tindakan</Baris>
                            <Baris label="Biaya Overtime"><strong>{rupiah(rincian.amounts.overtime)}</strong></Baris>
                            <Baris label="Lewat batas">{waktuMelewatiBatas ?? 'Check-out belum tercatat'}</Baris>
                            <Baris label="Terakhir oleh">{namaPegawai(lastOvertime?.processed_by) ?? 'Petugas tidak tercatat'}</Baris>
                          </>}
                  </div>
                </div>
              </Panel>

              <Panel judul="Rincian Transaksi" ikon={ReceiptText}>
                <div className="dtx-tabel"><table><thead><tr><th>No.</th><th>Tipe Kamar</th><th>No. Kamar</th><th>Paket / Biaya</th><th>Jumlah</th></tr></thead><tbody>
                  {financeVerified ? <>
                    <tr><td>1</td><td>{roomType?.name?.toUpperCase() ?? '—'}</td><td>{room?.room_number ?? '—'}</td><td>{kodePaket(packageItem?.name)}</td><td>{rupiah(hargaDasar ?? 0)}</td></tr>
                    {Number(rincian.extraGuests) > 0 && <tr><td>2</td><td colSpan={3}>Tamu Tambahan ({transaction.extra_guest_count} orang)</td><td>{rupiah(rincian.extraGuests ?? 0)}</td></tr>}
                    {transactionCharges.filter(event => event.kind === 'room_transfer').map((event, idx) =>
                      <tr key={event.id}><td>{2 + idx + (Number(rincian.extraGuests) > 0 ? 1 : 0)}</td><td colSpan={3}>Pindah Kamar · {tanggalHariWib(event.created_at)}</td><td>{rupiah(Number(event.amount))}</td></tr>)}
                    {transactionCharges.filter(event => event.kind === 'extend' || event.kind === 'overtime').map((event, idx) =>
                      <tr key={event.id}><td>{2 + idx + (Number(rincian.extraGuests) > 0 ? 1 : 0) + transactionCharges.filter(item => item.kind === 'room_transfer').length}</td><td colSpan={3}>{detailChargeLabel[event.kind as DetailChargeKind]} · {tanggalHariWib(event.created_at)}</td><td>{rupiah(Number(event.amount))}</td></tr>)}
                  </> : <tr><td colSpan={5} className="dtx-pemeriksaan">{financeLoading ? 'Memuat rincian biaya resmi…' : 'Rincian biaya belum dapat diverifikasi.'}</td></tr>}
                </tbody></table></div>
                <div className="dtx-total dtx-total-besar"><span>Total Transaksi</span><strong>{uangTerlihat(total)}</strong></div>
              </Panel>
            </div>

            <div className="dtx-kolom">
              <Panel judul="Pembayaran" ikon={CircleDollarSign}>
                <div className="dtx-bayar"><span>Total Tagihan</span><strong>{uangTerlihat(total)}</strong></div>
                <div className="dtx-bayar"><span>DP</span><span>{uangTerlihat(uangMuka)}</span></div>
                <div className="dtx-riwayat-bayar" aria-label="Riwayat pembayaran tercatat">
                  <div className="dtx-riwayat-bayar-judul">
                    <strong>Riwayat Pembayaran</strong>
                    <span>{groupsReady?paymentGroups.length:transactionPayments.length} pembayaran{jumlahMetodePembayaran > 1 ? ` · ${jumlahMetodePembayaran} metode` : ''}</span>
                  </div>
                  {transactionPayments.length === 0
                    ? <p className="dtx-riwayat-bayar-kosong">Belum ada pembayaran tercatat.</p>
                    : !groupsReady ? <p className="dtx-riwayat-bayar-kosong">{groupQuery.isError?'Kelompok pembayaran belum terverifikasi.':'Memeriksa kelompok pembayaran…'} {groupQuery.isError&&<button type="button" className="dtx-refresh" onClick={()=>void groupQuery.refetch()}>Coba lagi</button>}</p>
                    : <ol className="dtx-riwayat-bayar-list">
                        {paymentGroups.map(({anchor:payment,parts,ids,total,stay}, index) => <li key={payment.id}>
                          <div className="dtx-riwayat-bayar-utama">
                            <span className="dtx-riwayat-bayar-nomor">{index + 1}</span>
                            <strong className="dtx-riwayat-bayar-metode">{parts.length>1?'Pembayaran Gabungan':payment.method.toUpperCase()}</strong>
                            <strong className="dtx-riwayat-bayar-nominal">{rupiah(total)}</strong>
                          </div>
                          {parts.length>1&&<div className="ml-7 mt-1 space-y-1">{[...new Set(parts.map(part=>part.method))].map(method=><div key={method} className="flex justify-between gap-2 text-xs"><span className="font-semibold">{method.toUpperCase()}</span><span>{rupiah(parts.filter(part=>part.method===method).reduce((sum,part)=>sum+Number(part.amount),0))}</span></div>)}</div>}
                          <div className="dtx-riwayat-bayar-meta">
                            <span>{stay ? 'Pembayaran Tindakan Menginap' : payment.kind === 'dp' ? 'DP' : payment.charge_event_id && chargeById.has(payment.charge_event_id)
                              ? `Pembayaran ${detailChargeLabel[chargeById.get(payment.charge_event_id)?.kind as DetailChargeKind] ?? 'biaya tambahan'}`
                              : 'Pembayaran'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{tanggalHariWib(payment.created_at)} · {jamWib(payment.created_at)} WIB</span>
                            {namaPegawai(payment.recorded_by) && <span>· Oleh {namaPegawai(payment.recorded_by)}</span>}
                          </div>
                          {!restricted && !viewOnly && konfirmasi.pdfAvailable && <div className="flex flex-wrap items-center gap-2 mt-2">
                            <button type="button" className="dtx-refresh" disabled={!!historyBusy} onClick={()=>void downloadHistory(payment.id,ids,stay?{number:transaction.transaction_number,batch:stay}:undefined)}><Download size={13}/>{historyBusy===payment.id?'Menyiapkan…':'PDF'}</button>
                            {featureFlags.receipt58mm && <ReceiptPrintButton paymentId={payment.id}/>}
                          </div>}
                        </li>)}
                      </ol>}
                  {historyNotice && <p className="text-xs mt-2" role="status">{historyNotice}</p>}
                </div>
                <div className="dtx-bayar dtx-dibayar"><span>Total Dibayar</span><strong>{uangTerlihat(rincian.paid)}</strong></div>
                <div className="dtx-total"><span>Sisa Tagihan</span><strong>{uangTerlihat(rincian.outstanding)}</strong></div>
                {financeVerified && (rincian.overpaid ?? 0) > 0 &&
                  <p className="dtx-pemeriksaan" role="status">Kelebihan pembayaran terdeteksi: {rupiah(rincian.overpaid ?? 0)}. Perlu pemeriksaan, bukan otomatis menjadi pendapatan tambahan.</p>}
                {!financeVerified && <div className="dtx-billing-warning" role="alert">
                  <AlertTriangle size={16} aria-hidden="true"/>
                  <div><strong>Rincian keuangan belum terverifikasi</strong>
                    <p>{financeLoading ? 'Sedang memuat pembayaran dan biaya resmi.' :
                      financeError ? 'Pembayaran atau biaya tambahan gagal dimuat. Jangan gunakan angka sementara untuk closing.' :
                      rincian.issues.join(' ')}</p>
                    {!financeLoading && <button type="button" className="dtx-refresh" onClick={() => {
                      void Promise.allSettled([payments.refresh(), chargeEvents.refresh(), transactions.refresh()]);
                    }}><RefreshCw size={13}/> Muat ulang rincian</button>}
                  </div>
                </div>}
              </Panel>

              <Panel judul="Riwayat Transaksi & Penanganan" ikon={History}>
                <ol className="dtx-linimasa">{peristiwa.map(e => <li key={e.key} className={e.nada ? `dtx-nada-${e.nada}` : undefined}>
                  <span className="dtx-bulat"><e.ikon /></span>
                  <div className="dtx-kartu">
                    <div className="dtx-kartu-atas"><strong>{e.judul}</strong><span>{tanggalHariWib(e.waktu)}</span></div>
                    <div className="dtx-kartu-bawah">
                      <span className="dtx-kartu-kiri">
                        {e.metode
                          ? <>{e.metode} <span aria-hidden>·</span> <b>{rupiah(e.jumlah ?? 0)}</b></>
                          : e.ket
                            ? <em>{e.ket}</em>
                            : <>Oleh : <b>{e.oleh ?? '—'}</b></>}
                      </span>
                      <span className="dtx-kartu-kanan">{e.waktu ? `${jamWib(e.waktu)} WIB` : ''}</span>
                    </div>
                    {e.metode && <p className="dtx-kartu-oleh">Oleh : <b>{e.oleh ?? '—'}</b></p>}
                    {e.metode && e.ket && <p><em>{e.ket}</em></p>}
                  </div>
                </li>)}</ol>
              </Panel>

              <section className="dtx-panel dtx-catatan">
                <div className="dtx-catatan-kepala"><h3><NotebookPen /><span>Catatan</span></h3>{catatan.length > 0 && <button type="button" className="dtx-lihat" aria-expanded={lihatCatatan} onClick={() => setLihatCatatan(v => !v)}>Lihat semua ({catatan.length})</button>}</div>
                <p className="dtx-catatan-isi">{catatan[0]?.body || guest?.notes || 'Tidak ada catatan.'}</p>
                {lihatCatatan && <div className="dtx-semua" role="dialog" aria-label="Semua catatan"><div className="dtx-semua-kepala"><strong>Semua Catatan</strong><button type="button" aria-label="Tutup catatan" onClick={() => setLihatCatatan(false)}><X /></button></div>
                  {catatan.map(n => <div key={n.id} className="dtx-semua-item"><p>{n.created_at ? waktuWib(n.created_at) : 'Waktu tidak diketahui'} · {n.author_name ?? 'Penulis tidak diketahui'}{n.author_role ? ` (${n.author_role})` : ''}</p><strong>{n.body}</strong></div>)}</div>}
              </section>
            </div>
          </div>
        </div>

        <footer className="dtx-pied">
          <p><strong>Terakhir diubah :</strong> {jejakWib(transaction.updated_at)}</p>
          <div className="dtx-aksi">
            {!viewOnly && <>
              {!restricted && <TambahTamuAction
                transactionId={transaction.id}
                transactionNumber={transaction.transaction_number}
                guestCount={transaction.guest_count}
                status={transaction.status}
                archived={Boolean(transaction.demo_archived_at)}
                className="dtx-tombol"
                onSuccess={async () => {
                  await Promise.allSettled([
                    transactions.refresh(), payments.refresh(), logs.refresh(), chargeEvents.refresh(),
                  ]);
                }}
              />}
              <div className="dtx-pdf">
                <button type="button" className="dtx-tombol" aria-expanded={bukaPdf} onClick={() => setBukaPdf(v => !v)}><Download />Ringkasan Transaksi<ChevronDown className="dtx-panah" /></button>
                {bukaPdf && <div className="dtx-pdf-menu"><AksiPdfStruk hook={konfirmasi} transactionId={transaction.id} ringkas forceSummary /></div>}
              </div>
              <span className="dtx-cetak">
                {featureFlags.receipt58mm
                  ? <ReceiptTransactionButton transactionNumber={transaction.transaction_number} label="Cetak Struk" />
                  : <button type="button" disabled title="Cetak struk pembayaran resmi belum diaktifkan. Owner dapat mencoba printer dengan tombol Tes Printer 58 mm."><Printer />Cetak Struk</button>}
                {posisiKode === 'owner' && <ReceiptPrinterTestButton />}
                {posisiKode === 'owner' && import.meta.env['VITE_POS58_DEMO_ENABLED'] === 'true' && <Pos58DemoDownload />}
              </span>
            </>}
            {transaction.demo_archived_at && <span className="text-xs font-semibold">Arsip DEMO</span>}
            {!viewOnly && onDeleted && !transaction.demo_archived_at && <TombolHapusDemo kind="transaction" id={transaction.id} code={transaction.transaction_number}
              name={guest?.full_name ?? 'Tamu'} amount={financeVerified && total !== null ? rupiah(total) : 'Nominal belum terverifikasi'}
              onDeleted={onDeleted} />}
            {!viewOnly && onDeleted && !transaction.demo_archived_at && <TombolHapusDemo kind="archive" id={transaction.id} code={transaction.transaction_number}
              name={guest?.full_name ?? 'Tamu'} amount={financeVerified && total !== null ? rupiah(total) : 'Nominal belum terverifikasi'}
              onDeleted={onDeleted} />}
            <button type="button" className="dtx-tutup" onClick={onClose}>Tutup</button>
          </div>
        </footer>
      </div>
    </div>
  );
}
