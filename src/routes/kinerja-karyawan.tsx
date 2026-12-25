import {createFileRoute} from '@tanstack/react-router';
import {lazy, Suspense} from 'react';
import constructionSign from '@/assets/Under-Construction-PNG-Image-File.png';
import {Kerangka} from '@/components/kerangka';
import {meta} from '@/lib/meta';
import {usePeran} from '@/lib/peran';
import {canViewKinerjaPreview} from '@/lib/kinerja-preview-access';

const KinerjaKaryawanPreview=lazy(()=>import('@/components/kinerja-karyawan-preview').then(module=>({default:module.KinerjaKaryawanPreview})));

export const Route=createFileRoute('/kinerja-karyawan')({
  head:()=>meta('Kinerja Karyawan','Produktivitas tim dan komisi bulanan.'),
  component:HalamanKinerja,
});

function UnderConstruction(){
  return <section aria-labelledby="kinerja-construction-title" className="mx-auto flex min-h-[clamp(320px,calc(100dvh-320px),720px)] w-full max-w-5xl flex-col items-center justify-center gap-3 px-4 py-8 text-center text-[#f5f2eb] lg:min-h-[clamp(360px,calc(100dvh-300px),900px)]">
    <img src={constructionSign} alt="UNDER CONSTRUCTION" className="h-auto w-64 max-w-full object-contain sm:w-80 lg:w-[360px]" />
    <h2 id="kinerja-construction-title" className="text-base font-semibold text-[#e7d4ac] sm:text-lg">Fitur Sedang Dalam Pengembangan</h2>
    <p className="max-w-2xl text-sm leading-relaxed text-[#c5c0b7]">Kami sedang mempersiapkan fitur Kinerja Karyawan untuk memberikan pengalaman yang lebih baik.</p>
    <p className="text-xs text-[#a8a298]">Terima kasih atas kesabaran Anda.</p>
  </section>;
}

function HalamanKinerja(){
  const {masuk,peran,posisiKode}=usePeran();
  if(!masuk||!canViewKinerjaPreview(peran,posisiKode))return null;
  if(peran!=='owner')return <Kerangka judul="Kinerja Karyawan" keterangan="Fitur sedang dalam pengembangan."><UnderConstruction/></Kerangka>;
  return <Kerangka judul="Kinerja Karyawan" keterangan="Produktivitas tim, kontribusi omzet, dan akumulasi komisi bulanan."><Suspense fallback={<p role="status">Memuat Kinerja Karyawan…</p>}><KinerjaKaryawanPreview/></Suspense></Kerangka>;
}
