import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, Eye, Search } from 'lucide-react';
import { DetailTransaksi } from '@/components/detail-transaksi';
import { TombolHapusDemo } from '@/components/hapus-data-demo';
import { IkonWhatsApp } from '@/components/ikon-whatsapp';
import { bolehHubungiTamu } from '@/lib/aksi-operasional';
import { openWhatsApp, contextualTransactionDraft } from '@/lib/whatsapp';
import { Kerangka } from '@/components/kerangka';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { rupiah } from '@/lib/data-contoh';
import { supabase } from '@/integrations/supabase/client';
import { meta } from '@/lib/meta';
import { usePeran } from '@/lib/peran';
import '@/components/transaksi-warm.css';
import { NAMA_BULAN, periodeWib, tanggalTransaksi, TRANSAKSI_PER_HALAMAN } from '@/lib/transaksi-filter';
import { transaksiQuery, transaksiTanggalQuery, transaksiHariTetanggaQuery, tahunTransaksiQuery } from '@/lib/transaksi-query';
import { pilihHariAwalTransaksi, tanggalHariIniWib } from '@/lib/transaksi-hari';
import { summarizeTransactionPayments, transactionPaymentTotal, totalVisibleTransactionPayments } from '@/lib/transaksi-payment-summary';

export const Route = createFileRoute('/transaksi')({
  ssr: false,
  head: () => meta('Daftar Transaksi', 'Penelusuran transaksi Baturaden 25 Homestay berdasarkan bulan, tahun, dan nomor transaksi.'),
  validateSearch: (s: Record<string, unknown>): { bulan?: number | undefined; tahun?: number | undefined; cari?: string | undefined; halaman?: number | undefined; tanggal?: string | undefined } => ({
    bulan: typeof s['bulan'] === 'number' ? s['bulan'] : undefined,
    tahun: typeof s['tahun'] === 'number' ? s['tahun'] : undefined,
    cari: typeof s['cari'] === 'string' ? s['cari'] : '',
    halaman: typeof s['halaman'] === 'number' ? s['halaman'] : 1,
    tanggal: typeof s['tanggal'] === 'string' ? s['tanggal'] : '',
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    const kini = periodeWib();
    const filter = normalisasi(deps, kini);
    const dates = await context.queryClient.ensureQueryData(transaksiTanggalQuery(filter.bulan, filter.tahun));
    const tanggal = pilihHariAwalTransaksi(filter, dates);
    await Promise.all([
      context.queryClient.ensureQueryData(transaksiQuery({ ...filter, tanggal })),
      context.queryClient.ensureQueryData(tahunTransaksiQuery),
    ]);
  },
  pendingComponent: () => <Kerangka judul="Daftar Transaksi"><p role="status" className="text-muted-foreground">Memuat transaksi…</p></Kerangka>,
  errorComponent: () => <Kerangka judul="Daftar Transaksi"><p role="alert">Daftar transaksi tidak dapat dimuat.</p><Button variant="outline" className="mt-4" onClick={() => window.location.reload()}>Coba lagi</Button></Kerangka>,
  notFoundComponent: () => <Kerangka judul="Daftar Transaksi"><p>Transaksi tidak ditemukan.</p></Kerangka>,
  component: Halaman,
});

function normalisasi(s: { bulan?: number | undefined; tahun?: number | undefined; cari?: string | undefined; halaman?: number | undefined; tanggal?: string | undefined }, kini: { bulan: number; tahun: number }) {
  const bulan = s.bulan !== undefined && Number.isInteger(s.bulan) && s.bulan >= 0 && s.bulan <= 12 ? s.bulan : kini.bulan;
  const tahun = s.tahun !== undefined && Number.isInteger(s.tahun) && s.tahun >= 1 && s.tahun <= 9998 ? s.tahun : kini.tahun;
  const tanggal = s.tanggal ?? '';
  const benar = /^\d{4}-\d{2}-\d{2}$/.test(tanggal)
    && !Number.isNaN(new Date(`${tanggal}T00:00:00+07:00`).getTime())
    && tanggal.startsWith(`${tahun}-`)
    && (bulan === 0 || tanggal.slice(5, 7) === String(bulan).padStart(2, '0'));
  return {
    bulan,
    tahun,
    cari: (s.cari ?? '').trim(),
    halaman: s.halaman !== undefined && Number.isFinite(s.halaman) ? Math.max(1, Math.floor(s.halaman)) : 1,
    tanggal: benar ? tanggal : '',
  };
}
const labels = { booking: 'BOOKING', check_in: 'CHECK-IN', check_out: 'SELESAI', cancelled: 'DIBATALKAN' };
function jam(value: string | null) {
  return value ? new Date(value).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).replace(':', '.') : '—';
}
function tanggalSingkatWib(value: string | null) {
  return value ? new Date(value).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short',
  }) : '';
}
function Halaman() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const filter = normalisasi(search, periodeWib());
  const tanggalBulan = useSuspenseQuery(transaksiTanggalQuery(filter.bulan, filter.tahun));
  const hariIni = tanggalHariIniWib();
  const tanggalTampil = pilihHariAwalTransaksi(filter, tanggalBulan.data, hariIni);
  const { data } = useSuspenseQuery(transaksiQuery({ ...filter, tanggal: tanggalTampil }));
  const showDetails = true; // Daily list opens immediately; a date click is not required.
  const navigasiHari = useQuery({
    ...transaksiHariTetanggaQuery(tanggalTampil),
    enabled: !filter.cari && Boolean(tanggalTampil),
  });
  const pageIds = data.rows.map(tr => tr.id);
  const metodePembayaran = useQuery({
    queryKey: ['metode-transaksi-daftar', pageIds.join('|')],
    enabled: showDetails && pageIds.length > 0,
    queryFn: async () => {
      const payments: { transaction_id: string; method: string; amount: number }[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data: rows, error } = await supabase.from('payments')
          .select('transaction_id,method,amount')
          .in('transaction_id', pageIds)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(offset, offset + 499);
        if (error) throw error;
        payments.push(...(rows ?? []));
        if ((rows?.length ?? 0) < 500) break;
      }
      return summarizeTransactionPayments(payments);
    },
    staleTime: 15_000,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const { data: tahunTersedia } = useSuspenseQuery(tahunTransaksiQuery);
  const queryClient = useQueryClient();
  const { posisiKode } = usePeran();
  const [cari, setCari] = useState(search.cari ?? '');
  const [detail, setDetail] = useState<string | null>(null);
  function refreshSetelahHapus(id: string) {
    setDetail(current => current === id ? null : current);
    void queryClient.invalidateQueries({ queryKey: ['daftar-transaksi'] });
    void queryClient.invalidateQueries({ queryKey: ['tanggal-daftar-transaksi'] });
    void queryClient.invalidateQueries({ queryKey: ['metode-transaksi-daftar'] });
    void queryClient.invalidateQueries({ queryKey: ['tahun-transaksi'] });
    void queryClient.invalidateQueries({ queryKey: ['keuangan-jejak-trx'] });
  }
  useEffect(() => setCari(search.cari ?? ''), [search.cari]);
  useEffect(() => {
    const channel = supabase.channel('daftar-transaksi-paginasi').on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, () => {
      void queryClient.invalidateQueries({ queryKey: ['daftar-transaksi'] });
      void queryClient.invalidateQueries({ queryKey: ['tahun-transaksi'] });
      void queryClient.invalidateQueries({ queryKey: ['tanggal-daftar-transaksi'] });
      void queryClient.invalidateQueries({ queryKey: ['metode-transaksi-daftar'] });
    }).on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => {
      void queryClient.invalidateQueries({ queryKey: ['metode-transaksi-daftar'] });
    }).subscribe(status => {
      if (status === 'SUBSCRIBED') {
        void queryClient.invalidateQueries({ queryKey: ['metode-transaksi-daftar'] });
      }
    });
    return () => { void supabase.removeChannel(channel); };
  }, [queryClient]);
  const ubah = (values: Partial<typeof filter>) => void navigate({ search: prev => ({ ...prev, ...values, halaman: values.halaman ?? 1 }) });
  const pages = Math.max(1, Math.ceil(data.total / TRANSAKSI_PER_HALAMAN));
  const groups = new Map<string, typeof data.rows>();
  for (const tr of data.rows) {
    const date = tanggalTransaksi(tr.created_at);
    groups.set(date, [...(groups.get(date) ?? []), tr]);
  }
  const tahun = [...new Set([...tahunTersedia, filter.tahun])].sort((a, b) => b - a);
  const tampilTanggal = (date: string) => new Date(`${date}T12:00:00+07:00`).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
  const pilihTanggal = (tanggal: string) => ubah({
    tanggal, bulan: Number(tanggal.slice(5, 7)), tahun: Number(tanggal.slice(0, 4)),
    cari: '', halaman: 1,
  });
  const tanggalSebelumnya = navigasiHari.data?.sebelumnya;
  const tanggalBerikutnya = navigasiHari.data?.berikutnya;
  const metode = (id: string) => metodePembayaran.isSuccess
    ? metodePembayaran.data[id]?.label ?? 'Belum tercatat'
    : metodePembayaran.isError ? 'Belum tersedia' : 'Memuat…';
  const nominalPembayaran = (id: string) => metodePembayaran.isSuccess
    ? rupiah(transactionPaymentTotal(id, metodePembayaran.data))
    : metodePembayaran.isError ? '—' : 'Memuat…';
  const totalPembayaranTampil = metodePembayaran.isSuccess
    ? totalVisibleTransactionPayments(pageIds, metodePembayaran.data)
    : null;
  const paginasi = (ringkas = false) => <div className="flex shrink-0 items-center gap-2">
    {!ringkas && <span className="mr-1 text-xs text-muted-foreground">Halaman {data.halaman} dari {pages}</span>}
    <Button size="icon" variant="outline" className="size-8 rounded-md" aria-label="Halaman sebelumnya" disabled={data.halaman <= 1} onClick={() => ubah({ halaman: data.halaman - 1 })}><ChevronLeft /></Button>
    {ringkas && <span className="min-w-8 text-center text-sm font-semibold text-gold-light">{data.halaman} / {pages}</span>}
    <Button size="icon" variant="outline" className="size-8 rounded-md" aria-label="Halaman berikutnya" disabled={data.halaman >= pages} onClick={() => ubah({ halaman: data.halaman + 1 })}><ChevronRight /></Button>
  </div>;
  return <Kerangka judul="Daftar Transaksi" keterangan="Pemantauan dan penelusuran transaksi">
    <div className="tx-warm tx-table-page">
    <div className="tx-filter tx-panel grid grid-cols-2 items-end gap-3 rounded-lg border border-gold/25 bg-card/70 p-3 sm:p-4 lg:grid-cols-[minmax(140px,.7fr)_minmax(130px,.6fr)_minmax(240px,1.5fr)]">
      <div className="space-y-2"><label className="text-xs text-muted-foreground" htmlFor="bulan-transaksi">Bulan</label><Select value={String(filter.bulan)} onValueChange={v => ubah({ bulan: Number(v), tanggal: '', halaman: 1 })}><SelectTrigger id="bulan-transaksi" className="h-11 bg-background/70 [&>span]:flex [&>span]:items-center"><span className="flex items-center gap-2"><CalendarDays className="size-4 text-gold" /><SelectValue /></span></SelectTrigger><SelectContent><SelectItem value="0">Semua Bulan</SelectItem>{NAMA_BULAN.map((b, i) => <SelectItem key={b} value={String(i + 1)}>{b}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2"><label className="text-xs text-muted-foreground" htmlFor="tahun-transaksi">Tahun</label><Select value={String(filter.tahun)} onValueChange={v => ubah({ tahun: Number(v), tanggal: '', halaman: 1 })}><SelectTrigger id="tahun-transaksi" className="h-11 bg-background/70 [&>span]:flex [&>span]:items-center"><span className="flex items-center gap-2"><CalendarDays className="size-4 text-gold" /><SelectValue /></span></SelectTrigger><SelectContent>{tahun.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent></Select></div>
      <form onSubmit={e => { e.preventDefault(); ubah({ cari, tanggal: '' }); }} className="tx-search col-span-2 flex h-11 min-w-0 items-center gap-2 rounded-md border border-gold/30 bg-background/70 pl-3 pr-1 lg:col-span-1"><Search className="size-4 shrink-0 text-muted-foreground" /><input aria-label="Pencarian transaksi" placeholder="Cari Nomor Transaksi..." value={cari} onChange={e => setCari(e.target.value)} className="h-full w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground" /><Button type="submit" size="sm" className="shrink-0">Cari</Button></form>
    </div>
    <section data-panel="transaksi-ringkas" className="tx-compact-nav tx-panel mt-3 rounded-xl border border-gold/25 px-3 py-3 sm:px-4" aria-label={filter.cari ? 'Hasil pencarian transaksi' : 'Navigasi manual hari transaksi'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-gold/25 bg-gold/10" aria-hidden="true"><CalendarDays className="size-5 text-gold" /></span>
          <div className="min-w-0">
            <h2 className="tx-nav-title text-lg font-bold leading-tight text-foreground">
              {filter.cari ? 'Hasil Pencarian Transaksi' : tampilTanggal(tanggalTampil)}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {filter.cari ? 'Nomor: ' + filter.cari + ' · ' : ''}{data.total} transaksi
            </p>
          </div>
        </div>
        {!filter.cari && <nav className="flex flex-wrap items-center gap-2" aria-label="Navigasi tanggal transaksi">
          <Button type="button" variant="outline" size="sm"
            disabled={navigasiHari.isPending || navigasiHari.isError || !tanggalSebelumnya}
            onClick={() => tanggalSebelumnya && pilihTanggal(tanggalSebelumnya)}>
            <ChevronLeft className="mr-1 size-4" />Sebelumnya
          </Button>
          <Button type="button" variant="outline" size="sm"
            disabled={navigasiHari.isPending || navigasiHari.isError || !tanggalBerikutnya}
            onClick={() => tanggalBerikutnya && pilihTanggal(tanggalBerikutnya)}>
            Berikutnya<ChevronRight className="ml-1 size-4" />
          </Button>
          {tanggalTampil !== hariIni && <Button type="button" size="sm" onClick={() => pilihTanggal(hariIni)}>Hari Ini</Button>}
        </nav>}
      </div>
      {!filter.cari && <>
        {navigasiHari.isError && <p role="alert" className="mt-2 text-xs text-bahaya-foreground">
          Navigasi tanggal belum dapat dimuat. <button type="button" className="underline" onClick={() => void navigasiHari.refetch()}>Coba lagi</button>
        </p>}
        <details className="mt-2 border-t border-gold/15 pt-2">
          <summary className="cursor-pointer text-xs font-medium text-gold-light">Pilih tanggal lain</summary>
          {tanggalBulan.data.length === 0
            ? <p className="py-2 text-xs text-muted-foreground">Tidak ada transaksi pada bulan/tahun ini. Gunakan Sebelumnya untuk melihat riwayat terdahulu.</p>
            : <div className="tx-date-pills mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {tanggalBulan.data.map(day => (
                <button key={day.tanggal} type="button" onClick={() => pilihTanggal(day.tanggal)}
                  aria-pressed={day.tanggal === tanggalTampil}
                  className={day.tanggal === tanggalTampil
                    ? 'tx-date-choice flex min-w-0 items-center justify-between gap-2 rounded-lg border border-gold bg-gold/20 px-3 py-2 text-left'
                    : 'tx-date-choice flex min-w-0 items-center justify-between gap-2 rounded-lg border border-gold/20 bg-background/65 px-3 py-2 text-left hover:border-gold/60'}>
                  <span className="min-w-0 text-xs font-semibold">{tampilTanggal(day.tanggal)}</span>
                  <span className="shrink-0 rounded-md border border-gold/30 bg-gold/10 px-1.5 py-0.5 text-xs font-bold tabular-nums text-gold-light">{day.total}</span>
                </button>
              ))}
            </div>}
        </details>
      </>}
    </section>
    {showDetails && !data.rows.length && <div className="tx-empty tx-panel rounded-lg border border-border py-12 text-center text-sm text-muted-foreground">{filter.cari ? 'Nomor transaksi tidak ditemukan.' : `Tidak ada transaksi pada ${tampilTanggal(tanggalTampil)}. Gunakan Sebelumnya untuk melihat transaksi terdahulu.`}</div>}
    {showDetails && <div className="mt-4 space-y-4">{[...groups].map(([date, rows]) => <section key={date} className="tx-day tx-panel rounded-lg border border-gold/20 bg-card/40 p-3 sm:p-4" aria-label={'Transaksi ' + date}>
      {filter.cari && <div className="mb-3 flex items-center gap-3"><h3 className="text-sm font-bold">{new Date(date + 'T12:00:00+07:00').toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' })}</h3><span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">{rows.length} transaksi</span></div>}
      <div className="tx-table-scroll" role="region" tabIndex={0} aria-label={'Tabel transaksi ' + date + ', geser mendatar untuk melihat semua kolom'}>
        <table className="tx-table">
          <colgroup><col className="tx-col-type"/><col className="tx-col-number"/><col className="tx-col-guest"/><col className="tx-col-trx"/><col className="tx-col-ci"/><col className="tx-col-co"/><col className="tx-col-payment"/><col className="tx-col-amount"/><col className="tx-col-status"/><col className="tx-col-actions"/></colgroup>
          <thead><tr>
            <th scope="col">Tipe Kamar</th>
            <th scope="col">No. Kamar</th>
            <th scope="col">Nama Tamu</th>
            <th scope="col">ID Transaksi</th>
            <th scope="col">Check-in</th>
            <th scope="col">Check-out</th>
            <th scope="col">Pembayaran</th>
            <th scope="col">Nominal</th>
            <th scope="col">Status</th>
            <th scope="col">Aksi</th>
          </tr></thead>
          <tbody>
            {rows.map(tr => {
              const phone = tr.guests?.phone?.replace(/\D/g, '').slice(-4) || '—';
              const waktuMasuk = tr.started_at ?? tr.scheduled_check_in;
              const waktuKeluar = tr.checked_out_at ?? tr.scheduled_check_out;
              return <tr key={tr.id} className="tx-table-row" data-status={tr.status}>
                <td><span className="tx-type" title={tr.rooms?.room_types?.name ?? 'Tipe belum tercatat'}>{tr.rooms?.room_types?.name ?? '—'}</span></td>
                <td><strong className="tx-room-number">{tr.rooms?.room_number ?? '—'}</strong></td>
                <td><div className="tx-guest"><strong title={tr.guests?.full_name ?? 'Nama tamu belum tercatat'}>{tr.guests?.full_name ?? 'Tamu'}</strong><small>WA · {phone}</small></div></td>
                <td>
                  <button type="button" className="tx-trx-link" title={'Lihat detail transaksi ' + tr.transaction_number}
                    aria-label={'Detail transaksi ' + tr.transaction_number} onClick={() => setDetail(tr.id)}>
                    {tr.transaction_number}
                  </button>
                </td>
                <td><time className="tx-time" dateTime={waktuMasuk ?? undefined} title={waktuMasuk ?? 'Belum ada waktu Check-in'}><strong>{jam(waktuMasuk)}</strong><small>{tanggalSingkatWib(waktuMasuk)}{!tr.started_at && waktuMasuk ? ' · Jadwal' : ''}</small></time></td>
                <td><time className="tx-time" dateTime={waktuKeluar ?? undefined} title={waktuKeluar ?? 'Belum ada waktu Check-out'}><strong>{jam(waktuKeluar)}</strong><small>{tanggalSingkatWib(waktuKeluar)}{!tr.checked_out_at && waktuKeluar ? ' · Jadwal' : ''}</small></time></td>
                <td><span className="tx-payment-method" title={metode(tr.id)}>{metode(tr.id)}</span></td>
                <td><strong className="tx-amount tabular-nums" title="Total pembayaran tercatat untuk ID ini">{nominalPembayaran(tr.id)}</strong></td>
                <td><span className="tx-status-pill" data-status={tr.status}><i aria-hidden="true"/>{labels[tr.status]}</span></td>
                <td>
                  <div className="tx-actions" role="group" aria-label={'Aksi transaksi ' + tr.transaction_number}>
                    <Button variant="outline" size="icon" className="tx-action-detail" title="Lihat detail transaksi" aria-label={'Lihat detail ' + tr.transaction_number}
                      onClick={() => setDetail(tr.id)}><Eye className="size-4" aria-hidden="true"/></Button>
                    <Button variant="outline" size="icon" className="tx-action-whatsapp" title="Hubungi tamu via WhatsApp" aria-label={'WhatsApp tamu ' + tr.transaction_number}
                      disabled={!bolehHubungiTamu(posisiKode, tr.guests?.phone)} onClick={() => {
                        if (!bolehHubungiTamu(posisiKode, tr.guests?.phone) || !tr.guests?.phone) return;
                        openWhatsApp(tr.guests.phone, contextualTransactionDraft(tr, tr.guests.full_name, tr.rooms?.room_number, tr.rooms?.room_types?.name));
                      }}><IkonWhatsApp /></Button>
                    <TombolHapusDemo kind="transaction" id={tr.id} code={tr.transaction_number}
                      name={tr.guests?.full_name ?? 'Tamu'} amount={tr.price_snapshot === null ? 'Nominal belum tercatat' : rupiah(tr.price_snapshot)}
                      onDeleted={() => refreshSetelahHapus(tr.id)} />
                    <TombolHapusDemo kind="archive" id={tr.id} code={tr.transaction_number}
                      name={tr.guests?.full_name ?? 'Tamu'} amount={tr.price_snapshot === null ? 'Nominal belum tercatat' : rupiah(tr.price_snapshot)}
                      onDeleted={() => refreshSetelahHapus(tr.id)} />
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <p className="tx-table-hint">Geser tabel ke kiri atau kanan untuk melihat semua kolom. Klik ID Transaksi atau ikon detail untuk membuka rincian.</p>
    </section>)}</div>}
    {showDetails && data.rows.length > 0 && <section className="tx-payments-summary tx-panel mt-3" aria-labelledby="tx-payments-total-heading">
      <div className="tx-payments-summary-header">
        <div>
          <h3 id="tx-payments-total-heading">Total Pembayaran</h3>
          <p>Untuk {data.rows.length} transaksi yang ditampilkan · Halaman {data.halaman} dari {pages}</p>
        </div>
      </div>
      {metodePembayaran.isError
        ? <div role="alert" className="tx-payments-summary-message">Ringkasan pembayaran belum dapat dimuat. <button type="button" onClick={() => void metodePembayaran.refetch()}>Coba lagi</button></div>
        : !totalPembayaranTampil
          ? <p role="status" className="tx-payments-summary-message">Memuat total pembayaran…</p>
          : <div className="tx-payments-summary-grid">
            <div className="tx-payments-summary-metric tx-payments-cash"><span>CASH</span><strong>{rupiah(totalPembayaranTampil.cash)}</strong></div>
            <div className="tx-payments-summary-metric tx-payments-qris"><span>QRIS</span><strong>{rupiah(totalPembayaranTampil.qris)}</strong></div>
            {totalPembayaranTampil.transfer > 0 && <div className="tx-payments-summary-metric tx-payments-transfer"><span>TRANSFER</span><strong>{rupiah(totalPembayaranTampil.transfer)}</strong></div>}
            <div className="tx-payments-summary-metric tx-payments-grand"><span>TOTAL</span><strong>{rupiah(totalPembayaranTampil.total)}</strong></div>
          </div>}
      <p className="tx-payments-summary-note">Mencakup DP, pelunasan dan seluruh pembayaran tambahan pada ID transaksi di halaman ini. Bukan total kas berdasarkan tanggal atau sesi pembayaran.</p>
    </section>}
    {pages > 1 && <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground"><span>{data.total ? `${(data.halaman - 1) * 20 + 1}–${Math.min(data.halaman * 20, data.total)} dari ${data.total} transaksi` : '0 transaksi'} · 20 per halaman</span>{paginasi(true)}</footer>}
    {detail && <DetailTransaksi transactionId={detail} onClose={() => setDetail(null)} onDeleted={() => refreshSetelahHapus(detail)} />}
    </div>
  </Kerangka>;
}
