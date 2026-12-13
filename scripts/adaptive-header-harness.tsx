import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AdaptiveMobileHeader,HeaderActions,HeaderProfileButton,HeaderNotificationButton,MobileDashboardGreeting} from '@/components/adaptive-header';
import '@/styles.css';
import {Donat} from '@/components/dashboard-income-composition';
function Harness(){
 const [expenseVisible,setExpenseVisible]=useState(true);
 const [unread,setUnread]=useState(125),[panel,setPanel]=useState(''),[profile,setProfile]=useState(false);
 function actions(compact:boolean){return <HeaderActions compact={compact}>
  <HeaderNotificationButton unread={unread} onClick={()=>setPanel('Pusat Notifikasi')}/>
  <HeaderProfileButton compact={compact} expanded={profile} onClick={()=>{setProfile(x=>!x);setPanel('Menu profil')}} avatar={<span className={`grid shrink-0 place-items-center rounded-full bg-gold text-black ${compact?'size-7':'size-9'}`}>P</span>} name="Nama Resepsionis Sangat Panjang" position="Resepsionis"/>
 </HeaderActions>;}
 return <><AdaptiveMobileHeader>{actions(true)}</AdaptiveMobileHeader><div className="hidden items-center justify-end p-4 lg:flex">{actions(false)}</div>
 <main className="p-4"><MobileDashboardGreeting greeting="Selamat malam" role="Resepsionis" date="Minggu, 13 Des 2026" time="18.11"/><button type="button" onClick={()=>setUnread(8)}>Delapan</button><button type="button" onClick={()=>setUnread(0)}>Nol</button><output>{panel}</output><button type="button" onClick={()=>setExpenseVisible(v=>!v)}>Sembunyikan pengeluaran QA</button>
 <div className="lg:ml-56"><div className="db-analytic-grid grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
 <section id="qa-income" className="panel-mewah db-analytic-panel flex min-w-0 flex-col p-4"><h2 className="font-serif text-lg">Pendapatan Hari Ini</h2><p className="text-xs">Komposisi berdasarkan metode pembayaran</p>
 <Donat data={[{label:'QRIS',warna:'#49a7db',nominal:690000},{label:'Transfer Bank',warna:'#d4af37',nominal:0},{label:'Cash',warna:'#4fba79',nominal:1075000}]} totalPemasukan={1765000} expense={expenseVisible?{label:'Pengeluaran Anda hari ini',amount:623000,error:false,onRetry:()=>{}}:undefined}/></section>
 <section id="qa-chart" className="panel-mewah db-analytic-panel flex min-w-0 flex-col p-4"><h2 className="font-serif text-lg">Grafik Pendapatan</h2><div className="db-income-chart mt-4 flex-1"/></section>
 <section className="panel-mewah db-analytic-panel flex min-w-0 flex-col p-4"><h2>Target Omzet</h2></section>
 </div></div></main></>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);
