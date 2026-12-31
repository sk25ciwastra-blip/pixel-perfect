import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {UtensilsCrossed,ChevronRight} from 'lucide-react';
import {FnbOrders} from '@/components/fnb-orders';
import {stageIcons,stageLabels} from '@/components/fnb-progress';
import {fnbCall,money,type GuestStaffContext} from '@/lib/fnb-guest';
import {dashboardFnbCounts,dashboardFnbStages,fnbPaidTurnover,fnbWibDate,type DashboardFnbStage,type DashboardFnbOrder} from '@/lib/dashboard-fnb-summary';
import '@/components/dashboard-fnb-summary.css';

export function DashboardFnbSummary(){
 const client=useQueryClient();
 const [stage,setStage]=useState<DashboardFnbStage|null>(null);
 const orderQuery=useQuery({queryKey:['dashboard-fnb-summary'],queryFn:async()=>{
  const data=await fnbCall<{orders:DashboardFnbOrder[]}>('fnb_order_context');
  if(!Array.isArray(data.orders))throw Error('Pesanan belum tersedia.');
  return dashboardFnbCounts(data.orders,fnbWibDate(Date.now()));
 },refetchInterval:15000,retry:false});
 const openQuery=useQuery({queryKey:['dashboard-fnb-qr-open'],queryFn:async()=>{
  const data=await fnbCall<GuestStaffContext>('fnb_guest_staff_context');
  if(typeof data.settings?.accepting_orders!=='boolean')throw Error('Status QR belum tersedia.');
  return data.settings.accepting_orders;
 },refetchInterval:15000,retry:false});
 const financeQuery=useQuery({queryKey:['dashboard-fnb-turnover'],queryFn:async()=>{
  const day=fnbWibDate(Date.now());
  return fnbPaidTurnover(await fnbCall<unknown>('fnb_finance_day',{_date:day}),day);
 },refetchInterval:15000,retry:false});
 const refresh=()=>{void client.invalidateQueries({queryKey:['dashboard-fnb-summary']});void client.invalidateQueries({queryKey:['dashboard-fnb-turnover']});};
 const open=openQuery.isError?undefined:openQuery.data;
 return <article className="panel-mewah db-fnb-summary db-fnb-current" aria-label="Dapur Baturaden">
  <header className="db-fnb-heading db-kpi-heading"><UtensilsCrossed aria-hidden="true"/><h2>Dapur Baturaden</h2><span className="db-fnb-qr-state" data-open={open===undefined?'unknown':String(open)} title="Status pemesanan mandiri" aria-label={open===undefined?'Status pemesanan mandiri belum tersedia':open?'Pemesanan mandiri OPEN':'Pemesanan mandiri CLOSED'}><i aria-hidden="true"/>{open===undefined?'—':open?'OPEN':'CLOSED'}</span></header>
  <div className="db-fnb-stages">{dashboardFnbStages.map(key=>{const Icon=stageIcons[key];const count=orderQuery.isError?undefined:orderQuery.data?.counts[key];
    return <button type="button" key={key} className="db-fnb-stage" data-tone={key} data-active={typeof count==='number'&&count>0} aria-haspopup="dialog" onClick={()=>setStage(key)}><Icon aria-hidden="true"/><span>{key==='complete'?'Selesai Hari Ini':stageLabels[key]}</span><strong className="tabular-nums">{count===undefined?'—':key==='complete'&&orderQuery.data?.historyLimited?'≥'+count:count}</strong></button>;
  })}</div>
  {orderQuery.isError&&<p role="status" className="text-xs text-muted-foreground">Data pesanan belum tersedia.</p>}
  {orderQuery.data?.historyLimited&&!orderQuery.isError&&<p className="text-xs text-muted-foreground">Selesai: berdasarkan riwayat yang tersedia.</p>}
  <div className="db-fnb-turnover"><div className="db-fnb-turnover-value"><span>Omzet F&B Hari Ini</span><strong>{financeQuery.isError||financeQuery.data===undefined?'—':money(financeQuery.data)}</strong></div><Link to="/food-beverage" search={{order:1}} className="db-fnb-link" aria-label="Lihat Aktivitas Pesanan"><span>Lihat Aktivitas</span><ChevronRight aria-hidden="true"/></Link></div>
  {stage&&<FnbOrders key={stage} dashboardStage={stage} onClose={()=>{setStage(null);refresh();}} onOrderChanged={refresh}/>}
 </article>;
}
