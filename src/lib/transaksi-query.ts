import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { bacaTransaksiOperasional } from './demo-archive';
import { filterTransaksi, periodeWib, rentangTransaksi, tanggalTransaksi, TRANSAKSI_PER_HALAMAN } from './transaksi-filter';
import { rentangHariTransaksiWib } from './transaksi-hari';

export type FilterDaftarTransaksi = { bulan: number; tahun: number; cari: string; halaman: number; tanggal?: string };
const selectTransaksi = '*, guests(full_name,phone), rooms(room_number,room_types(name))' as const;

export function transaksiQuery(filter: FilterDaftarTransaksi) {
  return queryOptions({
    queryKey: ['daftar-transaksi', filter],
    queryFn: async () => {
      const kriteria = filterTransaksi(filter.bulan, filter.tahun, filter.cari);
      const baca = (halaman: number) => bacaTransaksiOperasional(hanyaAktif => {
        const range = rentangTransaksi(halaman);
        let query = supabase.from('transactions').select(selectTransaksi, { count: 'exact' });
        if (hanyaAktif) query = query.is('demo_archived_at', null);
        if (kriteria.nomor) query = query.or(kriteria.nomor);
        else if (kriteria.teks) query = query.ilike('transaction_number', kriteria.teks);
        else if (filter.tanggal && /^\d{4}-\d{2}-\d{2}$/.test(filter.tanggal)) {
          const start = new Date(`${filter.tanggal}T00:00:00+07:00`);
          if (!Number.isNaN(start.getTime())) {
            query = query.gte('created_at', start.toISOString())
              .lt('created_at', new Date(start.getTime() + 86_400_000).toISOString());
          }
        }
        else if (kriteria.mulai && kriteria.akhir) query = query.gte('created_at', kriteria.mulai).lt('created_at', kriteria.akhir);
        return query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(range.awal, range.akhir);
      });
      let halaman = filter.halaman;
      let result = await baca(halaman);
      if (halaman > 1 && result.error?.code === 'PGRST103') {
        halaman = 1;
        result = await baca(halaman);
      }
      if (result.error) throw new Error('Daftar transaksi tidak dapat dimuat. Silakan coba lagi.');
      const akhir = Math.min(filter.halaman, Math.max(1, Math.ceil((result.count ?? 0) / TRANSAKSI_PER_HALAMAN)));
      if (akhir !== halaman) result = await baca(akhir);
      if (result.error) throw new Error('Daftar transaksi tidak dapat dimuat. Silakan coba lagi.');
      return { rows: result.data ?? [], total: result.count ?? 0, halaman: akhir };
    },
    staleTime: 15_000,
  });
}

export const tahunTransaksiQuery = queryOptions({
  queryKey: ['tahun-transaksi'],
  queryFn: async () => {
    const batas = (ascending: boolean) => bacaTransaksiOperasional(hanyaAktif => {
      const query = supabase.from('transactions').select('created_at');
      return (hanyaAktif ? query.is('demo_archived_at', null) : query).order('created_at', { ascending }).limit(1);
    });
    const [first, last] = await Promise.all([
      batas(true), batas(false),
    ]);
    if (first.error || last.error) throw new Error('Pilihan tahun tidak dapat dimuat. Silakan coba lagi.');
    const current = periodeWib().tahun;
    const awal = Math.min(current, first.data?.[0] ? periodeWib(new Date(first.data[0].created_at)).tahun : current);
    const akhir = Math.max(current, last.data?.[0] ? periodeWib(new Date(last.data[0].created_at)).tahun : current);
    return Array.from({ length: akhir - awal + 1 }, (_, i) => akhir - i);
  },
  staleTime: 60_000,
});

/** Month overview is independent of the 20-row history pagination.
 *  It reads only transaction dates in bounded batches.  Clicking a day then
 *  uses transaksiQuery's normal paginated full transaction query.
 */
export function transaksiTanggalQuery(bulan: number, tahun: number) {
  return queryOptions({
    queryKey: ['tanggal-daftar-transaksi', bulan, tahun],
    queryFn: async () => {
      const criteria = filterTransaksi(bulan, tahun, '');
      if (!criteria.mulai || !criteria.akhir) throw new Error('Periode riwayat tidak valid');
      const totals = new Map<string, number>();
      // Bounded pagination avoids the Supabase 1000-row response limit.
      for (let offset = 0; ; offset += 500) {
        const result = await bacaTransaksiOperasional(hanyaAktif => {
          let query = supabase.from('transactions').select('created_at')
            .gte('created_at', criteria.mulai!).lt('created_at', criteria.akhir!);
          if (hanyaAktif) query = query.is('demo_archived_at', null);
          return query.order('created_at', { ascending: false }).range(offset, offset + 499);
        });
        if (result.error) throw new Error('Tanggal riwayat belum dapat dimuat. Silakan coba lagi.');
        const rows = result.data ?? [];
        for (const tr of rows) {
          const day = tanggalTransaksi(tr.created_at);
          totals.set(day, (totals.get(day) ?? 0) + 1);
        }
        if (rows.length < 500) break;
      }
      return [...totals].sort(([a], [b]) => b.localeCompare(a)).map(([tanggal, total]) => ({ tanggal, total }));
    },
    staleTime: 15_000,
  });
}

/** One previous / next day that actually has a transaction, even across months
 *  and years. Reads only one timestamp per direction, respects demo archive
 *  rules and RLS, and never modifies a financial or transaction record.
 */
export function transaksiHariTetanggaQuery(tanggal: string) {
  return queryOptions({
    queryKey: ['navigasi-hari-transaksi', tanggal],
    queryFn: async () => {
      const range = rentangHariTransaksiWib(tanggal);
      const cariHari = (sebelumnya: boolean) => bacaTransaksiOperasional(hanyaAktif => {
        let query = supabase.from('transactions').select('created_at');
        if (hanyaAktif) query = query.is('demo_archived_at', null);
        return (sebelumnya ? query.lt('created_at', range.mulai) : query.gte('created_at', range.akhir))
          .order('created_at', { ascending: !sebelumnya })
          .limit(1);
      });
      const [prev, next] = await Promise.all([cariHari(true), cariHari(false)]);
      if (prev.error || next.error) throw new Error('Navigasi tanggal transaksi belum dapat dimuat.');
      return {
        sebelumnya: prev.data?.[0] ? tanggalTransaksi(prev.data[0].created_at) : null,
        berikutnya: next.data?.[0] ? tanggalTransaksi(next.data[0].created_at) : null,
      };
    },
    staleTime: 15_000,
  });
}
