import {createFileRoute} from '@tanstack/react-router';
import {useState} from 'react';
import {UtensilsCrossed} from 'lucide-react';
import '@/components/food-beverage.css';
import {Kerangka} from '@/components/kerangka';
import {FnbGuestAdmin} from '@/components/fnb-guest-admin';
import {FnbFinance} from '@/components/fnb-finance';
import {FnbOrders} from '@/components/fnb-orders';
import {FnbCatalog} from '@/components/fnb-catalog';
import {meta} from '@/lib/meta';
import {usePeran} from '@/lib/peran';
import {canViewFnbPlaceholder,canManageFnbCatalog,canChangeFnbStock} from '@/lib/fnb-placeholder-access';

export const Route=createFileRoute('/food-beverage')({
  head:()=>meta('Food & Beverage','Kelola katalog makanan dan minuman Baturaden 25 Homestay.'),
  validateSearch:(search:Record<string,unknown>)=>({order:search['order']===1||search['order']==='1'?1:undefined}),
  component:HalamanFnb,
});
const tabs=['Ringkasan','Pesanan','Daftar Menu','QR Kamar','Penjualan','Pengaturan'] as const;
type Tab=typeof tabs[number];
function HalamanFnb(){
  const {masuk,peran,posisiKode,training,nama}=usePeran();
  const {order}=Route.useSearch();
  const [tab,setTab]=useState<Tab>(order?'Pesanan':'Ringkasan');
  if(!masuk||!canViewFnbPlaceholder(peran,posisiKode))return null;
  const owner=canManageFnbCatalog(peran);
  const stock=canChangeFnbStock(peran,posisiKode,training.is_training);
  const allowed=tabs.filter(t=>owner||(t!=='Pengaturan'&&((t!=='Pesanan'&&t!=='QR Kamar'&&t!=='Penjualan')||stock)&&(posisiKode!=='housekeeping'||t==='Daftar Menu')));
  const current=allowed.includes(tab)?tab:allowed[0]??'Daftar Menu';
  return <Kerangka judul="Food & Beverage" keterangan="Kelola katalog makanan dan minuman Baturaden 25 Homestay.">
    <section className="fnb-halaman">
      <header className="fnb-kepala">
        <span className="fnb-lambang"><UtensilsCrossed aria-hidden="true"/></span>
        <div><h2>Dapur Baturaden</h2><p>Katalog dan pesanan internal makanan dan minuman</p></div>
        <span className="fnb-info">Dapur Baturaden</span>
      </header>
      <nav aria-label="Navigasi F&B" className="fnb-tabs">
        {allowed.map(t=><button key={t} type="button" aria-current={current===t?'page':undefined} onClick={()=>setTab(t)}>{t}</button>)}
      </nav>
      <section className="fnb-panel">
        <h3>{current}</h3>
        {current==='Ringkasan'?<>
          <div className="fnb-ringkasan">{(owner?[
            {label:'Pendapatan',icon:Wallet},{label:'Total Pesanan',icon:ClipboardList},{label:'Menunggu Diproses',icon:Clock3},{label:'Pesanan Selesai',icon:CircleCheck}
          ]:[{label:'Total Pesanan',icon:ClipboardList},{label:'Menunggu Diproses',icon:Clock3},{label:'Pesanan Selesai',icon:CircleCheck}]).map(({label,icon:Icon})=><div key={label} className="fnb-kpi"><Icon aria-hidden="true"/><div><p>{label}</p><strong>—</strong><span>Belum aktif</span></div></div>)}</div>
          {stock&&<button type="button" onClick={()=>setTab('Penjualan')} className="fnb-buka mr-2">Buka Penjualan</button>}
          {stock&&<button type="button" onClick={()=>setTab('Pesanan')} className="fnb-buka mr-2">Buka Pesanan</button>}
          <button type="button" onClick={()=>setTab('Daftar Menu')} className="fnb-buka">Buka Daftar Menu</button>
        </>:current==='Penjualan'&&stock?<FnbFinance owner={owner} key={peran+':'+posisiKode+':'+nama}/>:current==='Pesanan'&&stock?<FnbOrders key={peran+':'+posisiKode+':'+nama}/>:current==='QR Kamar'&&stock?<FnbGuestAdmin key={peran+':'+posisiKode+':'+nama} owner={owner}/>:current==='Daftar Menu'?<FnbCatalog key={peran+':'+posisiKode+':'+nama} owner={owner} stock={stock}/>:<p className="fnb-belum">Fitur ini belum diaktifkan untuk operasional.</p>}
      </section>
    </section>
  </Kerangka>;
}
