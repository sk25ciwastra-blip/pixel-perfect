import { PremiumSelect } from '@/components/premium-select';
import { createFileRoute } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, BedDouble, CalendarDays, History, TrendingUp, Coins, Layers, Settings, Download, Search, ReceiptText, Wallet, ArrowUpRight } from 'lucide-react';
import { Kerangka } from '@/components/kerangka';
import { Button } from '@/components/ui/button';
import { KeuanganArus } from '@/components/keuangan-arus';
import { rpc, useTable } from '@/lib/data-live';
import { usePeran } from '@/lib/peran';
import { rupiah } from '@/lib/data-contoh';
import { meta } from '@/lib/meta';
import { dalamPeriode, rentangLaporan, tanggalLaporan } from '@/lib/laporan-periode';
import { buatCsvLaporan } from '@/lib/laporan-export';
import { hitungArusKasBersih, labelHasilArusKas } from '@/lib/laporan-arus-kas';
import { transaksiBelumDiarsipkan } from '@/lib/demo-archive';
import { closingCommissionFigures, useFinalClosingCommission } from '@/lib/finance-closing-commission-history';
import '@/components/laporan.css';

type Bagian = 'operasional' | 'closing' | 'riwayat' | 'harian' | 'pendapatan';

export const Route = createFileRoute('/laporan')({
  validateSearch: (s: Record<string, unknown>): { bagian?: Bagian | undefined } => ({
    bagian: ['operasional', 'closing', 'riwayat', 'harian', 'pendapatan'].includes(String(s['bagian'])) ? s['bagian'] as Bagian : undefined,
  }),
  head: () => meta('Laporan Operasional', 'Closing shift, riwayat closing, dan rekap operasional Baturaden 25 Homestay.'),
  component: Halaman,
});

const jamWib = (iso?: string | null) => iso ? new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : '—';
const tanggalTeks = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('id-ID', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' });
const angkaSnapshot = (value: unknown): number | null => {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const angka = Number(value);
  return Number.isFinite(angka) ? angka : null;
};
const riwayatSnapshot = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const uangSnapshot = (s: Record<string, unknown>, key: string) => {
  const nominal = angkaSnapshot(s[key]);
  return nominal === null ? 'Tidak tercatat' : rupiah(nominal);
};


function Halaman() {
  const { peran } = usePeran();
  const isOwner = peran === 'owner';
  // Laporan is a single reporting page, never a menu of linked operational features.
  const sessions = useTable('finance_cash_sessions');
  // A database aggregate reveals only validated totals for sessions this
  // signed-in operator may view. Reading finance_deposits directly would
  // expose only own submissions under RLS and produce incorrect totals.
  const setoranClosing = useQuery({
    queryKey: ['laporan-setoran-closing-terkonfirmasi'],
    queryFn: async () => {
      const { data, error } = await rpc('read_visible_finance_deposit_totals_v2');
      if (error) throw new Error(error.message);
      if (!Array.isArray(data)) throw new Error('Ringkasan setoran tidak valid');
      const rows: Record<string, { receivedTotal: number; receivedCash: number; receivedTransfer: number; pendingCount: number }> = {};
      for (const item of data as Array<{ session_id: string; accepted_cash: number | string; accepted_transfer: number | string; accepted_total: number | string; pending_count: number | string }>) {
        const receivedCash = Number(item.accepted_cash);
        const receivedTransfer = Number(item.accepted_transfer);
        const receivedTotal = Number(item.accepted_total);
        const pendingCount = Number(item.pending_count);
        if (!item.session_id || !Number.isFinite(receivedCash) ||
          !Number.isFinite(receivedTransfer) || receivedTransfer < 0 ||
          !Number.isFinite(receivedTotal) || receivedTotal !== receivedCash + receivedTransfer ||
          receivedCash < 0 || !Number.isSafeInteger(pendingCount) || pendingCount < 0) {
          throw new Error('Data setoran tidak valid');
        }
        rows[item.session_id] = { receivedTotal, receivedCash, receivedTransfer, pendingCount };
      }
      return rows;
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
  const payments = useTable('payments');
  const transactions = useTable('transactions');
  const expenses = useTable('finance_expenses');
  // Cloud RLS only permits Owner to see all refund records; never pretend that
  // staff's partial refund visibility is a complete net cash-flow ledger.
  const refunds = useTable('finance_refunds', isOwner);
  const [pilihan, setPilihan] = useState(1);
  const [periode, setPeriode] = useState(() => rentangLaporan(1));

  const sesiSelesai = useMemo(() => sessions.rows.filter((s) => s.status === 'FINAL')
    .sort((a, b) => String(b.closed_at ?? b.created_at ?? '').localeCompare(String(a.closed_at ?? a.created_at ?? ''))), [sessions.rows]);
  const closingCommission = useFinalClosingCommission(sesiSelesai, true);

  const bayarPeriode = payments.rows.filter(p => dalamPeriode(p.created_at, periode));
  const biayaPeriode = expenses.rows.filter(p => dalamPeriode(p.created_at, periode));
  const refundPeriode = isOwner ? refunds.rows.filter(r => dalamPeriode(r.created_at, periode)) : [];
  const trxPeriode = transactions.rows.filter(t => dalamPeriode(t.created_at, periode));
  const jumlahArsip = trxPeriode.filter(t => !transaksiBelumDiarsipkan(t)).length;
  const penerimaan = bayarPeriode.reduce((sum, p) => sum + Number(p.amount), 0);
  const biaya = biayaPeriode.reduce((sum, p) => sum + Number(p.amount), 0);
  // Prive is cash withdrawn by Owner, not the operating cost of providing
  // accommodation. Keep total cash-out unchanged for cash-flow reconciliation
  // but display the categories distinctly instead of presenting all as Opex.
  const opex = biayaPeriode.filter(p => p.category?.toLowerCase() === 'opex').reduce((sum, p) => sum + Number(p.amount), 0);
  const prive = biayaPeriode.filter(p => p.category?.toLowerCase() === 'prive').reduce((sum, p) => sum + Number(p.amount), 0);
  const komisiCashDibayar = biayaPeriode.filter(p => p.category?.trim().toLowerCase() === 'komisi' && p.method === 'CASH').reduce((sum,p) => sum + Number(p.amount),0);
  const pengeluaranLain = biaya - opex - prive - komisiCashDibayar;
  const refundTotal = isOwner ? refundPeriode.reduce((sum, r) => sum + Number(r.amount), 0) : null;
  const arusKasBersih = hitungArusKasBersih(penerimaan, biaya, refundTotal);
  const hasilTercatat = arusKasBersih ?? penerimaan - biaya;
  const labelHasil = labelHasilArusKas(isOwner);
  const perMetode = bayarPeriode.reduce<Record<string, number>>((acc, p) => { acc[p.method] = (acc[p.method] ?? 0) + Number(p.amount); return acc; }, {});
  const rekap = useMemo(() => {
    const tanggal = new Set([...payments.rows, ...expenses.rows, ...transactions.rows, ...(isOwner ? refunds.rows : [])].filter(p => dalamPeriode(p.created_at, periode)).map(p => tanggalLaporan(p.created_at)));
    return [...tanggal].sort().reverse().map(tgl => {
      const trx = transactions.rows.filter(t => tanggalLaporan(t.created_at) === tgl);
      return {
        tgl, transaksi: trx.length, arsipDemo: trx.filter(t => !transaksiBelumDiarsipkan(t)).length,
        masuk: payments.rows.filter(p => tanggalLaporan(p.created_at) === tgl).reduce((sum, p) => sum + Number(p.amount), 0),
        keluar: expenses.rows.filter(p => tanggalLaporan(p.created_at) === tgl).reduce((sum, p) => sum + Number(p.amount), 0),
        ...(isOwner ? { refund: refunds.rows.filter(r => tanggalLaporan(r.created_at) === tgl).reduce((sum, r) => sum + Number(r.amount), 0) } : {}),
      };
    });
  }, [payments.rows, expenses.rows, transactions.rows, refunds.rows, isOwner, periode]);
  const loading = payments.loading || expenses.loading || transactions.loading || (isOwner && refunds.loading);
  const gagal = payments.error || expenses.error || transactions.error || sessions.error || (isOwner ? refunds.error : '');
  function exportCsv() {
    if (loading || gagal) return;
    const csv = buatCsvLaporan({
      awal: periode.awal, akhir: periode.akhir,
      penerimaan, pengeluaran: biaya, ...(isOwner ? { refund: refundTotal ?? 0 } : {}), jumlahTransaksi: trxPeriode.length, jumlahArsipDemo: jumlahArsip,
      rekap, metode: perMetode,
    });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Baturaden_25_Homestay_Laporan_${periode.awal}_${periode.akhir}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <Kerangka judul="Laporan Operasional" keterangan="Ringkasan kinerja, rekap harian, dan arsip Closing berdasarkan data asli yang tercatat.">
      <div className="lp-halaman lp-laporan-tunggal">
        <div className="lp-contenu">
          <div className="lp-toolbar">
            <strong>Periode laporan</strong>
            <label className="lp-select"><CalendarDays /><PremiumSelect aria-label="Periode laporan" value={pilihan} onChange={e => setPilihan(Number(e.target.value))}>
              <option value={1}>Hari Ini</option><option value={7}>7 Hari Terakhir</option><option value={30}>30 Hari Terakhir</option>
            </PremiumSelect></label>
            <div className="lp-dates"><CalendarDays />{tanggalTeks(periode.awal)} – {tanggalTeks(periode.akhir)}</div>
            <Button className="lp-afficher" onClick={() => setPeriode(rentangLaporan(pilihan))}><Search />Tampilkan</Button>
            <Button className="lp-export" variant="outline" disabled={loading || Boolean(gagal)} onClick={exportCsv} title="Unduh rekap harian periode terpilih dalam CSV"><Download />Ekspor CSV</Button>
          </div>
          {gagal && <p className="lp-error" role="alert">Sebagian laporan belum dapat dimuat. Periksa koneksi dan muat ulang sebelum menggunakan angka.</p>}
          <p className="mb-3 text-xs text-muted-foreground">Periode menggunakan WIB. Penerimaan dihitung berdasarkan waktu pembayaran, transaksi menurut tanggal dibuat. Arsip DEMO historis tetap ditandai, tidak dihapus.</p>
          <div className="lp-kpis">
            {[
              { label: 'Penerimaan Bruto', nilai: loading || payments.error ? '—' : rupiah(penerimaan), ikon: Coins },
              { label: 'Total Uang Keluar Tercatat', nilai: loading || expenses.error ? '—' : rupiah(biaya), ikon: Wallet },
              { label: 'Transaksi Baru', nilai: loading || transactions.error ? '—' : String(trxPeriode.length) + ' transaksi', ikon: BedDouble },
              { label: isOwner ? 'Arus Kas Setelah Refund' : 'Selisih Tercatat (belum termasuk Refund)', nilai: loading || gagal ? '—' : rupiah(hasilTercatat), ikon: TrendingUp },
            ].map(k => <article className="lp-kpi" key={k.label}><span className="lp-kpi-icon"><k.ikon /></span><div><p>{k.label}</p><strong>{k.nilai}</strong></div></article>)}
          </div>
          <div className="lp-grid">
            <section className="lp-panel lp-chart">
              <div className="lp-panel-head"><div className="lp-heading"><BarChart3 /><div><h2>Kinerja Keuangan</h2><p>Penerimaan dan uang keluar berdasarkan catatan periode.</p></div></div></div>
              {loading ? <div className="kf-chart-empty">Memuat laporan…</div>
                : gagal ? <div className="kf-chart-empty">Grafik belum dapat dimuat.</div>
                : <KeuanganArus penerimaan={bayarPeriode} pengeluaran={biayaPeriode} />}
              <p className="mt-2 text-xs text-muted-foreground">Grafik penerimaan bruto dan pengeluaran tercatat; nilai ini tidak sama dengan uang fisik di laci.</p>
            </section>
            <section className="lp-panel lp-summary">
              <div className="lp-heading"><Layers /><div><h2>Rincian Uang Keluar</h2><p>Komisi, biaya operasional, dan pengambilan Owner dibedakan.</p></div></div>
              <dl>
                <div><dt><Settings />Biaya Operasional (Opex)</dt><dd>{loading || expenses.error ? '—' : rupiah(opex)}</dd></div>
                <div><dt><Wallet />Prive / Pengambilan Owner</dt><dd>{loading || expenses.error ? '—' : rupiah(prive)}</dd></div>
                <div><dt><ReceiptText />Komisi Karyawan Dibayarkan (Cash)</dt><dd>{loading || expenses.error ? '—' : rupiah(komisiCashDibayar)}</dd></div>
                {pengeluaranLain !== 0 && <div><dt><ReceiptText />Pengeluaran Lain</dt><dd>{loading || expenses.error ? '—' : rupiah(pengeluaranLain)}</dd></div>}
                {isOwner && <div><dt><ArrowUpRight />Refund Tamu</dt><dd>{loading || refunds.error ? '—' : rupiah(refundTotal ?? 0)}</dd></div>}
              </dl>
              <div className="lp-result"><span>Selisih Penerimaan dan Uang Keluar</span><strong>{loading || gagal ? '—' : rupiah(hasilTercatat)}</strong></div>
              <p className="mt-2 text-xs text-muted-foreground">Selisih kas operasional bukan laba bersih akuntansi.</p>
            </section>
          </div>

          <section className="lp-panel" aria-labelledby="laporan-rekap">
            <div className="lp-panel-head"><div className="lp-heading"><CalendarDays /><div><h2 id="laporan-rekap">Rekap Harian</h2><p>Seluruh angka dari transaksi dan uang masuk/keluar, bukan tautan ke fitur lain.</p></div></div></div>
            <div className="lp-table-scroll"><table className="lp-table">
              <thead><tr><th>Tanggal WIB</th><th>Transaksi Baru</th><th>Penerimaan</th><th>Uang Keluar</th>{isOwner && <th>Refund</th>}<th>{labelHasil}</th></tr></thead>
              <tbody>{rekap.map(r => <tr key={r.tgl}>
                <td>{tanggalTeks(r.tgl)}</td>
                <td>{r.transaksi} transaksi{r.arsipDemo > 0 ? ' · ' + r.arsipDemo + ' Arsip DEMO' : ''}</td>
                <td>{rupiah(r.masuk)}</td><td>{rupiah(r.keluar)}</td>
                {isOwner && <td>{rupiah(r.refund ?? 0)}</td>}
                <td className={r.masuk - r.keluar - (r.refund ?? 0) < 0 ? 'lp-negative' : 'lp-positive'}>{rupiah(r.masuk - r.keluar - (r.refund ?? 0))}</td>
              </tr>)}</tbody>
            </table></div>
            {!rekap.length && <p className="lp-empty">{loading ? 'Memuat rekap…' : gagal ? 'Rekap belum tersedia.' : 'Belum ada catatan pada periode ini.'}</p>}
            <div className="lp-method-summary">
              <strong>Penerimaan menurut metode</strong>
              {Object.keys(perMetode).length === 0 ? <span>{loading ? 'Memuat…' : 'Belum tercatat'}</span> : Object.entries(perMetode).map(([metode, nominal]) =>
                <span key={metode}>{metode}: <b>{rupiah(nominal)}</b></span>)}
            </div>
          </section>

          <section className="lp-panel lp-closing-archive" id="laporan-closing" aria-labelledby="laporan-closing-title">
            <div className="lp-panel-head"><div className="lp-heading"><History /><div>
              <h2 id="laporan-closing-title">Riwayat Closing</h2>
              <p>Sesi FINAL yang dapat diakses, terbaru lebih dulu. Tanggal sesi berbeda dari waktu Closing dan tanggal pembayaran.</p>
            </div></div><span className="text-xs text-muted-foreground">{sessions.loading ? 'Memuat…' : sesiSelesai.length + ' sesi FINAL'}</span></div>
            <p className="mb-3 text-xs text-muted-foreground">Arsip Closing ditampilkan lintas periode. Nominal Setoran Cash/Transfer yang diterima Owner terlihat bagi seluruh karyawan yang berhak mengakses sesi, berdasarkan persetujuan yang tercatat.</p>
            {sessions.error ? <p role="alert" className="lp-error">Riwayat Closing gagal dibaca; tidak menampilkan angka sementara.</p>
              : sessions.loading ? <p role="status" className="lp-empty">Memuat riwayat Closing…</p>
              : sesiSelesai.length === 0 ? <p className="lp-empty">Belum ada Closing FINAL.</p>
              : <div className="lp-closing-list">{sesiSelesai.map(s => {
                const snap = riwayatSnapshot(s.closing_snapshot);
                const automatic = snap['settlement_mode'] === 'SYSTEM_CALCULATED';
                const totalSetoran = setoranClosing.data?.[s.id];
                const receivedTotal = totalSetoran?.receivedTotal ?? null;
                const receivedCash = totalSetoran?.receivedCash ?? null;
                const receivedTransfer = totalSetoran?.receivedTransfer ?? null;
                const pendingCount = totalSetoran?.pendingCount ?? null;
                const statusSetoranValid = setoranClosing.isSuccess && totalSetoran !== undefined;
                const sessionCommission = closingCommissionFigures(
                  snap, closingCommission.data?.[s.id]?.amount ?? null,
                  expenses.rows.filter(e => e.session_id === s.id),
                  !expenses.loading && !expenses.error,
                );
                const expected = angkaSnapshot(snap['expected_cash']);
                const split = automatic && snap['allocation_mode'] === 'SETOR_DIBAWA';
                const allocated = angkaSnapshot(split ? snap['setoran_terencana'] : snap['setor_cash']);
                return <article key={s.id} className="lp-closing-item">
                  <div className="lp-closing-main">
                    <div><strong>Sesi {s.operational_date}</strong><p>FINAL · {jamWib(s.closed_at)} WIB</p></div>
                    <div><span>{automatic ? 'Wajib Setor Cash (Sistem)' : 'Cash Fisik Closing'}</span><strong>{uangSnapshot(snap, automatic ? 'wajib_setor_cash' : 'physical_cash_count')}</strong></div>
                    <div><span>Komisi Resmi Sesi</span><strong>{sessionCommission.official === null ? 'Belum terverifikasi' : rupiah(sessionCommission.official)}</strong></div>
                    <div><span>Alokasi Setor {split ? 'Cash/Transfer' : 'Cash'}</span><strong>{uangSnapshot(snap, split ? 'setoran_terencana' : 'setor_cash')}</strong></div>
                    <div><span>Setoran Diterima Owner (Cash/Transfer)</span><strong>{statusSetoranValid && receivedTotal !== null ? rupiah(receivedTotal) : 'Belum terverifikasi'}</strong></div>
                  </div>
                  {setoranClosing.isError && <p role="alert" className="lp-error">Data penerimaan Setoran belum dapat dimuat. <button type="button" className="underline" onClick={() => void setoranClosing.refetch()}>Coba lagi</button></p>}
                  <details className="lp-closing-details">
                    <summary>Lihat rincian & rekonsiliasi</summary>
                    <dl className="lp-closing-breakdown">
                      <div><dt>Saldo awal {snap['opening_source_session_id'] ? '(Dibawa dari sesi sebelumnya)' : ''}</dt><dd>{uangSnapshot(snap, 'opening_cash')}</dd></div>
                      <div><dt>Penerimaan Cash</dt><dd>{uangSnapshot(snap, automatic ? 'cash' : 'cash_received')}</dd></div>
                      <div><dt>Pengeluaran Cash (termasuk komisi bila sudah dicatat)</dt><dd>{uangSnapshot(snap, automatic ? 'expenses_cash_total' : 'cash_expenses')}</dd></div>
                      <div><dt>Komisi Resmi (kewajiban sesi)</dt><dd>{sessionCommission.official === null ? 'Belum terverifikasi' : rupiah(sessionCommission.official)}</dd></div>
                      <div><dt>Komisi benar-benar dibayar Cash</dt><dd>{sessionCommission.cashPaid === null ? 'Belum terverifikasi' : rupiah(sessionCommission.cashPaid)}</dd></div>
                      <div><dt>Sisa Komisi belum tercatat dibayar</dt><dd>{sessionCommission.remaining === null ? 'Belum terverifikasi' : rupiah(sessionCommission.remaining)}</dd></div>
                      <div><dt>Status Komisi</dt><dd>{sessionCommission.status}</dd></div>
                      <div><dt>Refund Cash</dt><dd>{uangSnapshot(snap, automatic ? 'refunds_cash' : 'cash_refunds')}</dd></div>
                      <div><dt>Saldo Cash diharapkan</dt><dd>{expected === null ? 'Tidak tercatat' : rupiah(expected)}</dd></div>
                      {automatic && <>
                        <div><dt>Total Pendapatan Sesi</dt><dd>{uangSnapshot(snap,'total_gross')}</dd></div>
                        <div><dt>Komisi dicadangkan saat Closing</dt><dd>{uangSnapshot(snap,'commission_reserved')}</dd></div>
                        <div><dt>Wajib Setor Cash menurut sistem</dt><dd>{uangSnapshot(snap,'wajib_setor_cash')}</dd></div>
                        {split && <div><dt>Total Setoran Cash/Transfer direncanakan</dt><dd>{uangSnapshot(snap,'setoran_terencana')}</dd></div>}
                        <div><dt>Verifikasi uang fisik</dt><dd>Belum dihitung sistem; menunggu konfirmasi penerimaan Owner</dd></div>
                      </>}
                      {!automatic && <>
                        <div><dt>Cash fisik dihitung petugas</dt><dd>{uangSnapshot(snap, 'physical_cash_count')}</dd></div>
                        <div><dt>Selisih hitung fisik</dt><dd>{uangSnapshot(snap, 'cash_difference')}</dd></div>
                      </>}
                      <div><dt>Alokasi Di Laci</dt><dd>{uangSnapshot(snap, 'di_laci')}</dd></div>
                      <div><dt>Alokasi Dibawa (saldo awal sesi berikutnya, bukan omzet)</dt><dd>{uangSnapshot(snap, 'dibawa')}</dd></div>
                      <div><dt>Alokasi Setor Transfer dari Cash karyawan</dt><dd>{uangSnapshot(snap, 'setor_transfer')}</dd></div>
                      <div><dt>Setoran Cash diterima Owner</dt><dd>{statusSetoranValid && receivedCash !== null ? rupiah(receivedCash) : 'Belum terverifikasi'}</dd></div>
                      <div><dt>Setoran Transfer diterima Owner</dt><dd>{statusSetoranValid && receivedTransfer !== null ? rupiah(receivedTransfer) : 'Belum terverifikasi'}</dd></div>
                      <div><dt>Pengajuan Setoran menunggu Owner</dt><dd>{statusSetoranValid && pendingCount !== null ? String(pendingCount) + ' pengajuan' : 'Belum terverifikasi'}</dd></div>
                      <div><dt>Sisa alokasi Setor dibanding Setoran diterima</dt><dd>{statusSetoranValid && allocated !== null && receivedTotal !== null ? rupiah(allocated - receivedTotal) : 'Belum terverifikasi'}</dd></div>
                    </dl>
                    <p className="lp-note">Komisi Resmi adalah kewajiban perhitungan sesi, bukan bukti pembayaran tunai. {closingCommission.data?.[s.id]?.error ? 'Rekonsiliasi komisi historis belum dapat diakses oleh akun ini. ' : ''}{automatic ? 'Closing otomatis mencatat Wajib Setor berdasarkan buku kas; bukan bukti uang fisik sudah diterima. Owner tetap memverifikasi Setoran.' : 'Nilai negatif pada perbandingan bukan bukti uang hilang; periksa dokumen serah terima.'} Snapshot FINAL dan histori asli tidak diubah.</p>
                  </details>
                </article>;
              })}</div>}
          </section>
        </div>
      </div>
    </Kerangka>
  );
}
