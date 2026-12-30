import {createFileRoute} from '@tanstack/react-router';
import {useCallback,useState} from 'react';
import {LayoutDashboard,ClipboardList,ChefHat,UtensilsCrossed,Wallet,ChartNoAxesCombined,Settings,BellRing,ReceiptText} from 'lucide-react';
import {Button} from '@/components/ui/button';
import '@/components/tim-akses.css';
import '@/components/food-beverage.css';
import {Kerangka} from '@/components/kerangka';
import {FnbGuestAdmin} from '@/components/fnb-guest-admin';
import {FnbFinance} from '@/components/fnb-finance';
import {FnbOrders} from '@/components/fnb-orders';
import type {FnbStage} from '@/components/fnb-progress';
import {FnbCatalog} from '@/components/fnb-catalog';
import {meta} from '@/lib/meta';
import {usePeran} from '@/lib/peran';
import {canViewFnbPlaceholder,canManageFnbCatalog,canChangeFnbStock} from '@/lib/fnb-placeholder-access';

export const Route=createFileRoute('/food-beverage')({
  head:()=>meta('Food & Beverage','Kelola katalog makanan dan minuman Baturaden 25 Homestay.'),
  validateSearch:(search:Record<string,unknown>)=>({order:search['order']===1||search['order']==='1'?1:undefined}),
  component:HalamanFnb,
});
const tabs=[
  {label:'Dashboard',icon:LayoutDashboard},
  {label:'Pesanan',icon:ClipboardList},
  {label:'Dapur',icon:ChefHat},
  {label:'Daftar Menu',icon:UtensilsCrossed},
  {label:'Pengeluaran',icon:Wallet},
  {label:'Laporan',icon:ChartNoAxesCombined},
  {label:'Pengaturan',icon:Settings},
] as const;
type Tab=typeof tabs[number]['label'];
function HalamanFnb(){
  const {masuk,peran,posisiKode,training,nama}=usePeran();
  const {order}=Route.useSearch();
  const [tab,setTab]=useState<Tab>(order?'Pesanan':'Dashboard');
  const [orderFilter,setOrderFilter]=useState<FnbStage|null|undefined>(undefined);
  const [quickOrder,setQuickOrder]=useState(false);
  const [refreshSignal,setRefreshSignal]=useState(0);
  const orderChanged=useCallback(()=>setRefreshSignal(v=>v+1),[]);
  if(!masuk||!canViewFnbPlaceholder(peran,posisiKode))return null;
  const owner=canManageFnbCatalog(peran);
  const stock=canChangeFnbStock(peran,posisiKode,training.is_training);
  const allowed=tabs.filter(t=>stock||t.label==='Daftar Menu');
  const current=allowed.some(t=>t.label===tab)?tab:(allowed[0]?.label??'Daftar Menu');
  const identity=peran+':'+posisiKode+':'+nama;
  return <Kerangka judul="Food & Beverage" keterangan="Kelola katalog makanan dan minuman Baturaden 25 Homestay.">
    <section className="fnb-halaman ta-halaman">
      <nav aria-label="Navigasi F&B" className="ta-tabs fnb-tabs" role="tablist">
        {allowed.map(({label,icon:Icon})=><Button key={label} type="button" variant={current===label?'default':'outline'} aria-selected={current===label} role="tab" onClick={()=>{setOrderFilter(undefined);setTab(label);}}><Icon aria-hidden="true"/>{label}</Button>)}
      </nav>
      <section className="fnb-panel ta-isi" role="tabpanel" aria-label={current}>
        {current==='Dashboard'&&stock?<div className="space-y-4">
          <section className="fnb-quick-panel" aria-labelledby="fnb-quick-heading">
            <h3 className="fnb-quick-heading" id="fnb-quick-heading"><BellRing aria-hidden="true"/>Aksi Cepat</h3>
            <div className="fnb-quick-actions">
              <button type="button" className="fnb-quick-action" data-primary="true" onClick={()=>setQuickOrder(true)}><UtensilsCrossed aria-hidden="true"/>Order Baru</button>
              <button type="button" className="fnb-quick-action" onClick={()=>{setOrderFilter(undefined);setTab('Pengeluaran');}}><ReceiptText aria-hidden="true"/>Catat Pengeluaran</button>
            </div>
          </section>
          <FnbFinance owner={owner} summary key={identity+':daily:'+refreshSignal}/>
          <FnbOrders mode="dashboard" refreshSignal={refreshSignal} onViewAll={stage=>{setOrderFilter(stage);setTab('Pesanan');}} key={identity+':dashboard'}/>
          {quickOrder&&<FnbOrders key={identity+':quick-order'} onClose={()=>{setQuickOrder(false);orderChanged();}} onOrderChanged={orderChanged}/>} 
        </div>:current==='Pesanan'&&stock?<FnbOrders initialFilter={orderFilter} key={identity+':orders'}/>:current==='Dapur'&&stock?<FnbOrders mode="kitchen" key={identity+':kitchen'}/>:current==='Pengeluaran'&&stock?<FnbFinance owner={owner} section="expenses" key={identity+':expenses'}/>:current==='Laporan'&&stock?<FnbFinance owner={owner} section="report" key={identity+':report'}/>:current==='Pengaturan'&&stock?<div className="space-y-6"><FnbGuestAdmin key={identity} owner={owner}/>{owner&&<FnbFinance owner section="settings" key={identity+':settings'}/>}</div>:<FnbCatalog key={identity} owner={owner} stock={stock}/>}
      </section>
    </section>
  </Kerangka>;
}
