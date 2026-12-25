import {createFileRoute} from '@tanstack/react-router';
import {lazy, Suspense} from 'react';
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
  return <section aria-labelledby="kinerja-construction-title" className="mx-auto flex min-h-[340px] w-full max-w-3xl flex-col items-center justify-center gap-4 rounded-2xl border border-[#e7dcc8] bg-[#fffcf6] px-6 py-12 text-center text-[#29251f]">
    <svg aria-hidden="true" viewBox="0 0 200 140" className="h-36 w-48 max-w-full">
      <ellipse cx="100" cy="125" rx="85" ry="7" fill="#29251f" opacity=".09"/>
      <path d="M22 110 L40 60 L58 110 Z M142 110 L160 60 L178 110 Z" fill="#d99a36"/>
      <path d="M31 85 H49 L53 96 H27 Z M151 85 H169 L173 96 H147 Z" fill="#fff4d8"/>
      <rect x="17" y="109" width="46" height="9" rx="3" fill="#9a681d"/>
      <rect x="137" y="109" width="46" height="9" rx="3" fill="#9a681d"/>
      <rect x="65" y="70" width="8" height="53" rx="2" fill="#777"/>
      <rect x="127" y="70" width="8" height="53" rx="2" fill="#777"/>
      <rect x="47" y="63" width="106" height="30" rx="5" fill="#e5ae49"/>
      <path d="M48 63 H62 L45 93 H31 Z M78 63 H92 L75 93 H61 Z M108 63 H122 L105 93 H91 Z M138 63 H152 L135 93 H121 Z" fill="#353535"/>
      <circle cx="100" cy="30" r="23" fill="#d6ad58" opacity=".15"/>
      <g transform="translate(100 30)" stroke="#a77a2b" strokeWidth="4" fill="none" strokeLinecap="round">
        <circle r="12"/><circle r="4"/>
        {[0,45,90,135,180,225,270,315].map(a=><path key={a} d="M0 -13 V-18" transform={`rotate(${a})`}/>)}
      </g>
    </svg>
    <h2 id="kinerja-construction-title" className="text-xl font-bold tracking-wide sm:text-2xl">UNDER CONSTRUCTION</h2>
    <p className="font-semibold">Fitur Sedang Dalam Pengembangan</p>
    <p className="max-w-md text-sm leading-relaxed text-[#665d50]">Kami sedang mempersiapkan fitur Kinerja Karyawan untuk memberikan pengalaman yang lebih baik.</p>
    <p className="text-xs text-[#665d50]">Terima kasih atas kesabaran Anda.</p>
  </section>;
}

function HalamanKinerja(){
  const {masuk,peran,posisiKode}=usePeran();
  if(!masuk||!canViewKinerjaPreview(peran,posisiKode))return null;
  if(peran!=='owner')return <Kerangka judul="Kinerja Karyawan" keterangan="Fitur sedang dalam pengembangan."><UnderConstruction/></Kerangka>;
  return <Kerangka judul="Kinerja Karyawan" keterangan="Produktivitas tim, kontribusi omzet, dan akumulasi komisi bulanan."><Suspense fallback={<p role="status">Memuat Kinerja Karyawan…</p>}><KinerjaKaryawanPreview/></Suspense></Kerangka>;
}
