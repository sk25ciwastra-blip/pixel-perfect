import { tanggalTransaksi } from './transaksi-filter';

type PeriodeHari = { bulan: number; tahun: number; cari: string; tanggal?: string };
type HariTransaksi = { tanggal: string; total: number };

/** The date of the list is always grounded in WIB, including after reload. */
export function tanggalHariIniWib(now = new Date()) {
  return tanggalTransaksi(now.toISOString());
}

/** Default to today, or to the newest available recorded day in a chosen historical period. */
export function pilihHariAwalTransaksi(
  filter: PeriodeHari,
  daftarHari: readonly HariTransaksi[],
  hariIni = tanggalHariIniWib(),
) {
  if (filter.cari) return '';
  if (filter.tanggal) return filter.tanggal;
  const currentYear = Number(hariIni.slice(0, 4));
  const currentMonth = Number(hariIni.slice(5, 7));
  if (filter.tahun === currentYear && (filter.bulan === 0 || filter.bulan === currentMonth)) {
    return hariIni;
  }
  const first = daftarHari[0]?.tanggal;
  if (first) return first;
  // An empty selected period still has a navigable anchor, not an empty
  // "choose a date" state. Previous day can jump into earlier periods.
  const lastMonth = filter.bulan || 12;
  const lastDay = new Date(Date.UTC(filter.tahun, lastMonth, 0)).getUTCDate();
  return `${filter.tahun}-${String(lastMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

export function rentangHariTransaksiWib(tanggal: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) throw new Error('Tanggal transaksi tidak valid');
  const start = new Date(`${tanggal}T00:00:00+07:00`);
  if (!Number.isFinite(start.getTime()) || tanggalTransaksi(start.toISOString()) !== tanggal) {
    throw new Error('Tanggal transaksi tidak valid');
  }
  return {
    mulai: start.toISOString(),
    akhir: new Date(start.getTime() + 86_400_000).toISOString(),
  };
}
