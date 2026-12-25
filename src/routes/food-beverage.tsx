import {createFileRoute} from '@tanstack/react-router';
import constructionSign from '@/assets/Under-Construction-PNG-Image-File.png';
import {Kerangka} from '@/components/kerangka';
import {meta} from '@/lib/meta';
import {usePeran} from '@/lib/peran';
import {canViewFnbPlaceholder} from '@/lib/fnb-placeholder-access';

export const Route=createFileRoute('/food-beverage')({
  head:()=>meta('Food & Beverage','Dapur Baturaden — fitur sedang dalam pengembangan.'),
  component:HalamanFnb,
});

function UnderConstruction(){
  return <section aria-labelledby="fnb-construction-title" className="fnb-construction mx-auto flex min-h-[clamp(320px,calc(100dvh-320px),720px)] w-full max-w-5xl flex-col items-center justify-center gap-3 px-4 py-8 text-center text-[#f5f2eb] lg:min-h-[clamp(360px,calc(100dvh-300px),900px)]">
    <img src={constructionSign} alt="UNDER CONSTRUCTION" className="h-auto w-64 max-w-full object-contain sm:w-80 lg:w-[360px]" />
    <h2 id="fnb-construction-title" className="text-base font-semibold text-[#e7d4ac] sm:text-lg">Fitur Sedang Dalam Pengembangan</h2>
    <p className="max-w-2xl text-sm leading-relaxed text-[#c5c0b7]">Kami sedang mempersiapkan fitur Food & Beverage Dapur Baturaden untuk memberikan pengalaman yang lebih baik.</p>
    <p className="text-xs text-[#a8a298]">Terima kasih atas kesabaran Anda.</p>
  </section>;
}

function HalamanFnb(){
  const {masuk,peran,posisiKode}=usePeran();
  if(!masuk||!canViewFnbPlaceholder(peran,posisiKode))return null;
  return <Kerangka judul="Food & Beverage" keterangan="Dapur Baturaden — fitur sedang dalam pengembangan."><UnderConstruction/></Kerangka>;
}
