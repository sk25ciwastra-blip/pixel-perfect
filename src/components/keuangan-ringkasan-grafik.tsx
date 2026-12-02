import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartNoAxesCombined, ChartColumn, ChartPie, CreditCard, CalendarDays } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useTable } from '@/lib/data-live';
import { rupiah } from '@/lib/data-contoh';
import { financeExpenseDayWib } from '@/lib/finance-expense-period';
import { displayExpenseOptionName, type ExpenseOptionAlias } from '@/lib/finance-expense-display';
import {
  overviewPeriodWib, paymentOverview, expenseOverview, transactionOverview,
  type OverviewPeriod, type OverviewMoneyRow, type OverviewTransactionRow, type OverviewExtendRow,
} from '@/lib/finance-overview-data';
import './keuangan-ringkasan-grafik.css';

const PERIODS=['Harian','Mingguan','Bulanan'] as const;
const COLORS=['var(--premium-success)','var(--gold-krem)','var(--premium-info)','var(--v0-ungu)','var(--premium-danger)','var(--premium-muted)'];
const PAGE_SIZE=200;
const MAX_ROWS=20000;

// Every query uses the current user's Supabase session/RLS. We paginate rather
// than relying on a first-page 1000-row limit, and fail closed at 20k rows.
async function pages<T>(fetchPage:(from:number,to:number)=>Promise<T[]>):Promise<T[]> {
  const collected:T[]=[];
  for(let start=0;start<MAX_ROWS;start+=PAGE_SIZE) {
    const rows=await fetchPage(start,start+PAGE_SIZE-1);
    collected.push(...rows);
    if(rows.length<PAGE_SIZE) return collected;
  }
  throw new Error('Data periode melebihi batas 20.000 catatan. Tidak menggunakan angka parsial.');
}
function ChartPanel({title,description,Icon,children,footer}:{title:string;description:string;Icon:typeof ChartNoAxesCombined;children:ReactNode;footer?:ReactNode}) {
  return <section className="kf-overview-chart-card" aria-label={title}>
    <div className="kf-overview-chart-header">
      <span className="kf-overview-chart-icon"><Icon size={19} aria-hidden="true"/></span>
      <div className="min-w-0"><h3>{title}</h3><p>{description}</p></div>
    </div>
    <div className="kf-overview-chart-body">{children}</div>
    {footer && <div className="kf-overview-chart-footer">{footer}</div>}
  </section>;
}
function ChartState({busy,error,empty,children}:{busy:boolean;error:unknown;empty:boolean;children:ReactNode}) {
  if(busy) return <p role="status" className="kf-overview-placeholder">Memuat data periode…</p>;
  if(error) return <p role="alert" className="kf-overview-placeholder">Data belum dapat diverifikasi. Periksa akses atau koneksi.</p>;
  if(empty) return <p className="kf-overview-placeholder">Belum ada catatan untuk periode ini.</p>;
  return <>{children}</>;
}
function MiniLegend({items,format}:{items:{name:string;value:number}[];format:(n:number)=>string}) {
  return <ul className="kf-overview-legend">
    {items.map((row,i)=><li key={row.name}>
      <span className="kf-overview-legend-dot" style={{background:COLORS[i%COLORS.length]}} aria-hidden="true"/>
      <span className="truncate" title={row.name}>{row.name}</span>
      <strong className="tabular-nums">{format(row.value)}</strong>
    </li>)}
  </ul>;
}

export function KeuanganRingkasanGrafik({isTraining}:{isTraining:boolean}) {
  const [period,setPeriod]=useState<OverviewPeriod>('Mingguan');
  const [day,setDay]=useState(()=>financeExpenseDayWib());
  const today=financeExpenseDayWib();
  const range=useMemo(()=>overviewPeriodWib(period,day),[period,day]);
  const enabled=!isTraining;
  const dates=[range.startIso,range.endIso];

  const payments=useQuery({
    queryKey:['keuangan-overview-payments-wib',...dates],
    enabled,
    queryFn:()=>pages<OverviewMoneyRow>(async (from,to)=>{
      const {data,error}=await supabase.from('payments')
        .select('id,created_at,amount,method')
        .gte('created_at',range.startIso).lt('created_at',range.endIso)
        .order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,to);
      if(error) throw new Error(error.message);
      if(!data) throw new Error('Data pembayaran tidak tersedia');
      return data;
    }),
    refetchInterval:60_000,refetchIntervalInBackground:false,refetchOnWindowFocus:true,staleTime:25_000,retry:1,
  });
  const expenses=useQuery({
    queryKey:['keuangan-overview-expenses-wib',...dates],
    enabled,
    queryFn:()=>pages<OverviewMoneyRow>(async (from,to)=>{
      const {data,error}=await supabase.from('finance_expenses')
        .select('id,created_at,amount,category')
        .gte('created_at',range.startIso).lt('created_at',range.endIso)
        .order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,to);
      if(error) throw new Error(error.message);
      if(!data) throw new Error('Data pengeluaran tidak tersedia');
      return data;
    }),
    refetchInterval:60_000,refetchIntervalInBackground:false,refetchOnWindowFocus:true,staleTime:25_000,retry:1,
  });
  const newlyCreated=useQuery({
    queryKey:['keuangan-overview-trx-created-wib',...dates],
    enabled,
    queryFn:()=>pages<OverviewTransactionRow>(async (from,to)=>{
      const {data,error}=await supabase.from('transactions')
        .select('id,created_at,started_at')
        .is('demo_archived_at',null)
        .gte('created_at',range.startIso).lt('created_at',range.endIso)
        .order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,to);
      if(error) throw new Error(error.message);
      if(!data) throw new Error('Data transaksi baru tidak tersedia');
      return data;
    }),
    refetchInterval:60_000,refetchIntervalInBackground:false,refetchOnWindowFocus:true,staleTime:25_000,retry:1,
  });
  const checkedIn=useQuery({
    queryKey:['keuangan-overview-trx-checkin-wib',...dates],
    enabled,
    queryFn:()=>pages<OverviewTransactionRow>(async (from,to)=>{
      const {data,error}=await supabase.from('transactions')
        .select('id,created_at,started_at')
        .is('demo_archived_at',null)
        .gte('started_at',range.startIso).lt('started_at',range.endIso)
        .order('started_at',{ascending:true}).order('id',{ascending:true}).range(from,to);
      if(error) throw new Error(error.message);
      if(!data) throw new Error('Data Check-in tidak tersedia');
      return data;
    }),
    refetchInterval:60_000,refetchIntervalInBackground:false,refetchOnWindowFocus:true,staleTime:25_000,retry:1,
  });
  const extendEvents=useQuery({
    queryKey:['keuangan-overview-extend-wib',...dates],
    enabled,
    queryFn:()=>pages<OverviewExtendRow>(async (from,to)=>{
      const {data,error}=await supabase.from('finance_charge_events')
        .select('id,created_at').eq('kind','extend')
        .gte('created_at',range.startIso).lt('created_at',range.endIso)
        .order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,to);
      if(error) throw new Error(error.message);
      if(!data) throw new Error('Data Extend tidak tersedia');
      return data;
    }),
    refetchInterval:60_000,refetchIntervalInBackground:false,refetchOnWindowFocus:true,staleTime:25_000,retry:1,
  });
  const options=useTable('finance_expense_options',enabled);
  const aliases=useTable('finance_expense_option_aliases',enabled);
  const methodData=useMemo(()=>payments.data?paymentOverview(payments.data,range,period):null,[payments.data,range,period]);
  const spending=useMemo(()=>expenses.data && !options.loading && !aliases.loading && !options.error && !aliases.error
    ?expenseOverview(expenses.data,raw=>displayExpenseOptionName('jenis',raw,options.rows,aliases.rows as ExpenseOptionAlias[]))
    :null,[expenses.data,options.rows,aliases.rows,options.loading,aliases.loading,options.error,aliases.error]);
  const transactionData=useMemo(()=>newlyCreated.data && checkedIn.data && extendEvents.data
    ? transactionOverview(range,period,newlyCreated.data,checkedIn.data,extendEvents.data):null,
    [range,period,newlyCreated.data,checkedIn.data,extendEvents.data]);
  const trxError=newlyCreated.error||checkedIn.error||extendEvents.error;
  const trxPending=newlyCreated.isPending||checkedIn.isPending||extendEvents.isPending;
  const categoriesError=expenses.error||options.error||aliases.error;

  return <section className="kf-overview-dashboard" aria-label="Grafik Ringkasan Keuangan">
    <div className="kf-overview-period">
      <div className="min-w-0">
        <h2>Grafik Keuangan</h2>
        <p>Semua grafik menggunakan periode WIB yang sama. Angka mengikuti data yang dapat diakses akun ini.</p>
      </div>
      <div className="kf-overview-period-controls">
        <div className="kf-overview-period-buttons" role="group" aria-label="Periode grafik">
          {PERIODS.map(value=><button key={value} type="button" aria-pressed={value===period}
            onClick={()=>setPeriod(value)}>{value}</button>)}
        </div>
        <label className="kf-overview-date"><CalendarDays size={15} aria-hidden="true"/>
          <input type="date" aria-label="Tanggal acuan grafik WIB" min="2020-01-01" max={today} value={day}
            onChange={event=>{const next=event.target.value;if(/^\d{4}-\d{2}-\d{2}$/.test(next)&&next>='2020-01-01'&&next<=today) setDay(next);}} />
        </label>
      </div>
    </div>
    <p className="kf-overview-period-caption">{range.subtitle}</p>
    {isTraining ? <p role="status" className="kf-overview-placeholder">Grafik keuangan historis tidak tersedia selama Training.</p> :
    <div className="kf-overview-four-grid">
      <ChartPanel title="Grafik Pendapatan" description="Penerimaan pembayaran bruto menurut waktu tercatat" Icon={ChartNoAxesCombined}
        footer={methodData&&<span>Jumlah penerimaan: <strong>{rupiah(methodData.total)}</strong> · Belum dikurangi refund</span>}>
        <ChartState busy={payments.isPending} error={payments.error} empty={!methodData || methodData.total===0}>
          <ResponsiveContainer width="100%" height={232}>
            <AreaChart data={methodData?.series??[]} margin={{top:12,right:8,left:0,bottom:4}}>
              <CartesianGrid stroke="var(--premium-line)" strokeDasharray="3 5" vertical={false}/>
              <XAxis dataKey="label" tick={{fontSize:10,fill:'var(--premium-ink)'}} tickLine={false} axisLine={false} minTickGap={22}/>
              <YAxis width={54} tick={{fontSize:10,fill:'var(--premium-muted)'}} tickFormatter={n=>Number(n)>=1000000?`${(Number(n)/1000000).toFixed(1)}jt`:`${Math.round(Number(n)/1000)}rb`} tickLine={false} axisLine={false}/>
              <Tooltip formatter={v=>rupiah(Number(v??0))} labelStyle={{color:'#29241c'}}/>
              <Area dataKey="penerimaan" name="Penerimaan" stroke="var(--premium-success)" fill="var(--premium-success)" fillOpacity={.14} strokeWidth={2.5} isAnimationActive={false}/>
            </AreaChart>
          </ResponsiveContainer>
        </ChartState>
      </ChartPanel>
      <ChartPanel title="Diagram Pengeluaran" description="Komposisi nominal menurut jenis pengeluaran" Icon={ChartPie}
        footer={spending&&<span>Total pengeluaran: <strong>{rupiah(spending.total)}</strong></span>}>
        <ChartState busy={expenses.isPending||options.loading||aliases.loading} error={categoriesError} empty={!spending||spending.total===0}>
          <div className="kf-overview-pie-layout">
            <ResponsiveContainer width="100%" height={218}>
              <PieChart>
                <Pie data={spending?.groups??[]} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={53} outerRadius={88} paddingAngle={2} isAnimationActive={false}>
                  {(spending?.groups??[]).map((v,i)=><Cell key={v.name} fill={COLORS[i%COLORS.length]}/>)}
                </Pie>
                <Tooltip formatter={v=>rupiah(Number(v??0))}/>
              </PieChart>
            </ResponsiveContainer>
            <MiniLegend items={spending?.groups??[]} format={rupiah}/>
          </div>
        </ChartState>
      </ChartPanel>
      <ChartPanel title="Grafik Transaksi" description="Transaksi baru, Check-in aktual, dan setiap Extend" Icon={ChartColumn}
        footer={transactionData&&<span>Baru: <strong>{transactionData.created}</strong> · Check-in: <strong>{transactionData.checkedIn}</strong> · Extend: <strong>{transactionData.extended}</strong></span>}>
        <ChartState busy={trxPending} error={trxError} empty={!transactionData||transactionData.created+transactionData.checkedIn+transactionData.extended===0}>
          <ResponsiveContainer width="100%" height={232}>
            <BarChart data={transactionData?.series??[]} margin={{top:12,right:8,left:0,bottom:4}} barGap={2}>
              <CartesianGrid stroke="var(--premium-line)" strokeDasharray="3 5" vertical={false}/>
              <XAxis dataKey="label" tick={{fontSize:10,fill:'var(--premium-ink)'}} tickLine={false} axisLine={false} minTickGap={23}/>
              <YAxis width={30} allowDecimals={false} tick={{fontSize:10,fill:'var(--premium-muted)'}} tickLine={false} axisLine={false}/>
              <Tooltip/>
              <Bar dataKey="transaksiBaru" name="Transaksi Baru" fill="var(--premium-success)" radius={[3,3,0,0]} isAnimationActive={false}/>
              <Bar dataKey="checkIn" name="Check-in" fill="var(--gold-krem)" radius={[3,3,0,0]} isAnimationActive={false}/>
              <Bar dataKey="extend" name="Extend" fill="var(--premium-info)" radius={[3,3,0,0]} isAnimationActive={false}/>
            </BarChart>
          </ResponsiveContainer>
          <div className="kf-overview-series-legend"><span>Transaksi Baru</span><span>Check-in</span><span>Extend</span></div>
        </ChartState>
      </ChartPanel>
      <ChartPanel title="Diagram Metode Pembayaran" description="Cash, QRIS, Transfer; pembayaran kombinasi dihitung per komponennya" Icon={CreditCard}
        footer={methodData&&<span>Total pembayaran: <strong>{rupiah(methodData.total)}</strong></span>}>
        <ChartState busy={payments.isPending} error={payments.error} empty={!methodData||methodData.total===0}>
          <div className="kf-overview-pie-layout">
            <ResponsiveContainer width="100%" height={218}>
              <PieChart>
                <Pie data={methodData?.methods??[]} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={53} outerRadius={88} paddingAngle={2} isAnimationActive={false}>
                  {(methodData?.methods??[]).map((v,i)=><Cell key={v.name} fill={COLORS[i%COLORS.length]}/>)}
                </Pie>
                <Tooltip formatter={v=>rupiah(Number(v??0))}/>
              </PieChart>
            </ResponsiveContainer>
            <MiniLegend items={methodData?.methods??[]} format={rupiah}/>
          </div>
        </ChartState>
      </ChartPanel>
    </div>}
  </section>;
}
