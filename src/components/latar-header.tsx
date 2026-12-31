import foodBeverage from '@/assets/header-food-beverage.png';
import booking from '@/assets/header-booking.jpg';
import tamu from '@/assets/header-tamu-jaipong.jpg';
import kamar from '@/assets/header-kamar.jpg';
import transaksi from '@/assets/header-transaksi.jpg';
import keuangan from '@/assets/header-keuangan.jpg';
import housekeeping from '@/assets/header-housekeeping-kasur.jpg';
import laporan from '@/assets/header-laporan-analisis.jpg';
import tim from '@/assets/header-tim.jpg';
import kinerja from '@/assets/header-kinerja-karyawan.jpg';
import pengaturan from '@/assets/header-pengaturan-meeting.jpg';
import bookingPagi from '@/assets/header-booking-pagi.webp.asset.json';
import tamuPagi from '@/assets/header-tamu-pagi.webp.asset.json';
import kamarPagi from '@/assets/header-kamar-pagi.webp.asset.json';
import transaksiPagi from '@/assets/header-transaksi-pagi.webp.asset.json';
import keuanganPagi from '@/assets/header-keuangan-pagi.webp.asset.json';
import housekeepingPagi from '@/assets/header-housekeeping-pagi.webp.asset.json';
import laporanPagi from '@/assets/header-laporan-pagi.webp.asset.json';
import foodBeveragePagi from '@/assets/header-food-beverage-pagi.webp.asset.json';
import timPagi from '@/assets/header-tim-pagi.webp.asset.json';
import kinerjaPagi from '@/assets/header-kinerja-pagi.webp.asset.json';
import pengaturanPagi from '@/assets/header-pengaturan-pagi.webp.asset.json';
import { useModeTampilan } from './mode-tampilan';

// Illustrative scenery and materials, never photographs of the actual business.
// Dashboard intentionally stays outside this mapping and keeps its own panorama.
const temaHeader: Record<string, { tema: string; gambar: string; posisi: string }> = {
  '/booking': { tema: 'braga', gambar: booking, posisi: 'object-[60%_50%] lg:object-[50%_50%]' },
  '/tamu': { tema: 'anyaman', gambar: tamu, posisi: 'object-[58%_55%] lg:object-[50%_55%]' },
  '/kamar': { tema: 'kayu', gambar: kamar, posisi: 'object-[65%_55%] lg:object-[50%_55%]' },
  '/transaksi': { tema: 'geometris', gambar: transaksi, posisi: 'object-[60%_60%] lg:object-[50%_60%]' },
  '/keuangan': { tema: 'art-deco', gambar: keuangan, posisi: 'object-[65%_60%] lg:object-[50%_60%]' },
  '/housekeeping': { tema: 'linen', gambar: housekeeping, posisi: 'object-[62%_50%] lg:object-[50%_50%]' },
  '/laporan': { tema: 'priangan', gambar: laporan, posisi: 'object-[60%_55%] lg:object-[50%_55%]' },
  '/food-beverage': { tema: 'kuliner', gambar: foodBeverage, posisi: 'object-[60%_50%] lg:object-[50%_50%]' },
  '/kinerja-karyawan': { tema: 'kinerja-tim', gambar: kinerja, posisi: 'object-[83%_45%] lg:object-[50%_5%]' },
  '/karyawan': { tema: 'ukiran', gambar: tim, posisi: 'object-[65%_50%] lg:object-[50%_50%]' },
  '/pengaturan': { tema: 'pendopo', gambar: pengaturan, posisi: 'object-[60%_45%] lg:object-[50%_45%]' },
  '/paket': { tema: 'pendopo', gambar: pengaturan, posisi: 'object-[60%_45%] lg:object-[50%_45%]' },
  '/tipe-kamar': { tema: 'pendopo', gambar: pengaturan, posisi: 'object-[60%_45%] lg:object-[50%_45%]' },
  '/daftar-pengeluaran': { tema: 'pendopo', gambar: pengaturan, posisi: 'object-[60%_45%] lg:object-[50%_45%]' },
  '/pengaturan-keuangan': { tema: 'pendopo', gambar: pengaturan, posisi: 'object-[60%_45%] lg:object-[50%_45%]' },
  '/pengaturan-keamanan': { tema: 'pendopo', gambar: pengaturan, posisi: 'object-[60%_45%] lg:object-[50%_45%]' },
  '/pengaturan-profil-homestay': { tema: 'pendopo', gambar: pengaturan, posisi: 'object-[60%_45%] lg:object-[50%_45%]' },
  '/pengaturan-manajemen-kamar': { tema: 'pendopo', gambar: pengaturan, posisi: 'object-[60%_45%] lg:object-[50%_45%]' },
  '/pengaturan-template-whatsapp': { tema: 'pendopo', gambar: pengaturan, posisi: 'object-[60%_45%] lg:object-[50%_45%]' },
  '/pengaturan-rekening-owner': { tema: 'pendopo', gambar: pengaturan, posisi: 'object-[60%_45%] lg:object-[50%_45%]' },
  '/pengaturan-metode-pembayaran': { tema: 'pendopo', gambar: pengaturan, posisi: 'object-[60%_45%] lg:object-[50%_45%]' },
};

const fotoPagi: Record<string, string> = {
  braga: bookingPagi.url, anyaman: tamuPagi.url, kayu: kamarPagi.url,
  geometris: transaksiPagi.url, 'art-deco': keuanganPagi.url, linen: housekeepingPagi.url,
  priangan: laporanPagi.url, kuliner: foodBeveragePagi.url, ukiran: timPagi.url,
  'kinerja-tim': kinerjaPagi.url, pendopo: pengaturanPagi.url,
};

export function LatarHeader({ path }: { path: string; dashboard?: boolean }) {
  const { mode } = useModeTampilan();
  const latar = temaHeader[path];
  if (!latar) return null;
  return <div aria-hidden="true" data-header-tema={latar.tema} className="latar-priangan latar-priangan-foto pointer-events-none absolute inset-0 overflow-hidden">
    <img src={mode === 'pagi' ? fotoPagi[latar.tema] ?? latar.gambar : latar.gambar} alt="" fetchPriority="high" width={1536} height={512} className={`absolute inset-0 h-full w-full object-cover ${latar.posisi}`} />
    <div className="selubung-priangan absolute inset-0" />
  </div>;
}