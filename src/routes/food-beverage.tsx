import {createFileRoute} from '@tanstack/react-router';
import {useState} from 'react';
import {Kerangka} from '@/components/kerangka';
import {FnbCatalog} from '@/components/fnb-catalog';
import {meta} from '@/lib/meta';
import {usePeran} from '@/lib/peran';
import {canViewFnbPlaceholder,canManageFnbCatalog,canChangeFnbStock} from '@/lib/fnb-placeholder-access';

export const Route=createFileRoute('/food-beverage')({
  head:()=>meta('Food & Beverage','Dapur Baturaden — Food & Beverage Management.'),
  component:HalamanFnb,
});
const tabs=['Overview','Pesanan','Daftar Menu','Penjualan','Pengaturan'] as const;
type Tab=typeof tabs[number];
function HalamanFnb(){
  const {masuk,peran,posisiKode,training,nama}=usePeran();
  const [tab,setTab]=useState<Tab>('Overview');
  if(!masuk||!canViewFnbPlaceholder(peran,posisiKode))return null;
  const owner=canManageFnbCatalog(peran);
  const stock=canChangeFnbStock(peran,posisiKode,training.is_training);
  const allowed=tabs.filter(t=>owner||(t!=='Penjualan'&&t!=='Pengaturan'&&(posisiKode!=='housekeeping'||t==='Daftar Menu')));
  const current=allowed.includes(tab)?tab:allowed[0]??'Daftar Menu';
  return <Kerangka judul="Food & Beverage" keterangan="Dapur Baturaden — Food & Beverage Management">
    <section className="mx-auto w-full max-w-6xl space-y-4 p-3 sm:p-5">
      <header className="rounded-xl border border-[#b99b60]/40 bg-[#24211c] p-5 text-[#f5f2eb]">
        <h2 className="text-2xl font-semibold">Dapur Baturaden</h2>
        <p className="mt-2 text-sm text-[#d4c9b6]">Persiapan katalog · transaksi belum aktif</p>
      </header>
      <nav aria-label="Navigasi F&B" className="flex flex-wrap gap-2">
        {allowed.map(t=><button key={t} type="button" aria-current={current===t?'page':undefined} onClick={()=>setTab(t)} className={'rounded-lg border px-4 py-2 text-sm font-medium '+(current===t?'border-[#b99b60] bg-[#24211c] text-[#f5f2eb]':'border-[#b99b60]/30 bg-[#f8f5ee] text-[#24211c]')}>{t}</button>)}
      </nav>
      <section className="panel-mewah rounded-xl border border-[#b99b60]/30 bg-[#f8f5ee] p-4 text-[#24211c] sm:p-5">
        <h3 className="text-lg font-semibold">{current}</h3>
        {current==='Overview'?<><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{(owner?['Pendapatan','Total Pesanan','Menunggu Diproses','Pesanan Selesai']:['Total Pesanan','Menunggu Diproses','Pesanan Selesai']).map(label=><div key={label} className="rounded-lg border border-[#b99b60]/30 p-3"><p className="text-xs">{label}</p><p className="mt-2 text-xl font-semibold">—</p><p className="text-xs">Belum aktif</p></div>)}</div><button type="button" onClick={()=>setTab('Daftar Menu')} className="mt-4 rounded-lg bg-[#24211c] px-4 py-2 text-sm text-white">Buka Daftar Menu</button></>:current==='Daftar Menu'?<FnbCatalog key={peran+':'+posisiKode+':'+nama} owner={owner} stock={stock}/>:<p className="mt-2 text-sm">Fitur ini belum diaktifkan untuk operasional.</p>}
      </section>
    </section>
  </Kerangka>;
}
