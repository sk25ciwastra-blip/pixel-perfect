import { PremiumDateTime } from '@/components/premium-date-time';
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartNoAxesCombined, ChartColumn, ChartPie, CreditCard, CalendarDays } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useTable } from '@/lib/data-live';
import { rupiah } from '@/lib/data-contoh';
import { financeExpenseDayWib } from '@/lib/finance-expense-period';
import { displayExpenseOptionName, splitExpenseNote, type ExpenseOptionAlias } from '@/lib/finance-expense-display';
import {
  overviewPeriodWib, paymentOverview, expenseOverview, transactionOverview, overviewPercent, transactionChartMax, TRANSACTION_BENCHMARK,
  type OverviewPeriod, type OverviewMoneyRow, type OverviewTransactionRow, type OverviewExtendRow,
} from '@/lib/finance-overview-data';
import './keuangan-ringkasan-grafik.css';

const PERIODS=['Harian','Mingguan','Bulanan'] as const;
const COLORS=['#0caf75','#f2ae27','#20a6f0','#a477f0','#fa7667','#13c9d1','#ea76ae','#8dd967'];
const TRANSACTION_COLORS={baru:'#13b979',checkin:'#f2ae27',extend:'#2999ed'};
const PAYMENT_COLORS:Record<string,string>={Cash:'#0caf75',QRIS:'#20a6f0',Transfer:'#f2ae27',Lainnya:'#a477f0'};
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
function ChartPanel({title,description,Icon,children,footer,tone}:{title:string;description:string;Icon:typeof ChartNoAxesCombined;children:ReactNode;footer?:ReactNode;tone:'income'|'expense'|'transaction'|'payment'}) {
  return <section className={`kf-overview-chart-card kf-overview-tone-${tone}`} aria-label={title}>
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
function MiniLegend({items,total,withCount=false,methodPalette=false}:{items:{name:string;value:number;count?:number}[];total:number;withCount?:boolean;methodPalette?:boolean}) {
  return <ul className="kf-overview-legend" aria-label="Rincian diagram">
    {items.map((row,i)=><li key={row.name} className="kf-overview-legend-row">
      <span className="kf-overview-legend-dot" style={{background:methodPalette ? (PAYMENT_COLORS[row.name]??COLORS[i%COLORS.length]) : COLORS[i%COLORS.length]}} aria-hidden="true"/>
      <span className="kf-overview-legend-name" title={row.name}>{row.name}
        <small>{overviewPercent(row.value,total)}%{withCount ? ` · ${row.count??0} transaksi` : ''}</small>
      </span>
      <strong className="tabular-nums">{rupiah(row.value)}</strong>
    </li>)}
  </ul>;
}
function InsightTiles({items}:{items:{label:string;value:string;detail?:string | undefined}[]}) {
  return <div className="kf-overview-insight-grid">
    {items.map(row=><div className="kf-overview-insight" key={row.label}>
      <span>{row.label}</span><strong className="tabular-nums">{row.value}</strong>
      {row.detail && <small title={row.detail}>{row.detail}</small>}
    </div>)}
  </div>;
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
        .select('id,created_at,amount,method,transaction_id')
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
        .select('id,created_at,amount,category,note')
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
    ?expenseOverview(
      expenses.data,
      raw=>displayExpenseOptionName('jenis',raw,options.rows,aliases.rows as ExpenseOptionAlias[]),
      note=>displayExpenseOptionName('keperluan',splitExpenseNote(note).keperluan,options.rows,aliases.rows as ExpenseOptionAlias[]),
    )
    :null,[expenses.data,options.rows,aliases.rows,options.loading,aliases.loading,options.error,aliases.error]);
  const transactionData=useMemo(()=>newlyCreated.data && checkedIn.data && extendEvents.data
    ? transactionOverview(range,period,newlyCreated.data,checkedIn.data,extendEvents.data):null,
    [range,period,newlyCreated.data,checkedIn.data,extendEvents.data]);
  const trxError=newlyCreated.error||checkedIn.error||extendEvents.error;
  const trxPending=newlyCreated.isPending||checkedIn.isPending||extendEvents.isPending;
  const categoriesError=expenses.error||options.error||aliases.error;
  const positiveDays=methodData?.series.filter(point=>point.penerimaan>0)??[];
  const peakDay=positiveDays.reduce<(typeof positiveDays)[number] | null>((best,point)=>!best||point.penerimaan>best.penerimaan?point:best,null);
  const leastDay=positiveDays.reduce<(typeof positiveDays)[number] | null>((best,point)=>!best||point.penerimaan<best.penerimaan?point:best,null);
  const incomeAverage=methodData&&range.keys.length>0 ? methodData.total/range.keys.length : 0;
  const busiestDay=transactionData?.series.reduce<(typeof transactionData.series)[number] | null>(
    (best,point)=>!best||point.transaksiBaru>best.transaksiBaru?point:best,null);
  const targetProgress=transactionData?Math.min(100,Math.round(transactionData.created/TRANSACTION_BENCHMARK*100)):0;
  const highestMethod=methodData?.methods[0]??null;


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
          <PremiumDateTime type="date" aria-label="Tanggal acuan grafik WIB" min="2020-01-01" max={today} value={day}
            onChange={event=>{const next=event.target.value;if(/^\d{4}-\d{2}-\d{2}$/.test(next)&&next>='2020-01-01'&&next<=today) setDay(next);}} />
        </label>
      </div>
    </div>
    <p className="kf-overview-period-caption">{range.subtitle}</p>
    {isTraining ? <p role="status" className="kf-overview-placeholder">Grafik keuangan historis tidak tersedia selama Training.</p> :
    <div className="kf-overview-four-grid">
      <ChartPanel tone="income" title="Grafik Pendapatan" description="Penerimaan pembayaran bruto berdasarkan waktu tercatat" Icon={ChartNoAxesCombined}
        footer={methodData&&<span>Total penerimaan <strong>{rupiah(methodData.total)}</strong> · Sebelum refund · {methodData.paymentCount} catatan pembayaran</span>}>
        <ChartState busy={payments.isPending} error={payments.error} empty={!methodData||methodData.total===0}>
          <InsightTiles items={[
            {label:'Total Penerimaan',value:rupiah(methodData?.total??0)},
            {label:period==='Harian'?'Rata-rata / Jam':'Rata-rata / Hari',value:rupiah(incomeAverage)},
            {label:'Penerimaan Tertinggi',value:rupiah(peakDay?.penerimaan??0),detail:peakDay?.label},
            {label:'Terendah (ada pembayaran)',value:rupiah(leastDay?.penerimaan??0),detail:leastDay?.label},
          ]}/>
          <div className="kf-overview-chart-plot">
            <ResponsiveContainer width="100%" height={226}>
              <AreaChart data={methodData?.series??[]} margin={{top:12,right:9,left:1,bottom:4}}>
                <defs><linearGradient id="b25-income-glow" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#15c78d" stopOpacity={0.48}/>
                  <stop offset="95%" stopColor="#54dceb" stopOpacity={0.035}/>
                </linearGradient></defs>
                <CartesianGrid stroke="#d9e3da" strokeDasharray="3 5" vertical={false}/>
                <XAxis dataKey="label" tick={{fontSize:10,fill:'#605a51'}} tickLine={false} axisLine={false} minTickGap={22}/>
                <YAxis width={54} tick={{fontSize:10,fill:'#605a51'}} tickFormatter={n=>Number(n)>=1000000?`${(Number(n)/1000000).toFixed(1)}jt`:`${Math.round(Number(n)/1000)}rb`} tickLine={false} axisLine={false}/>
                <Tooltip formatter={v=>rupiah(Number(v??0))} labelStyle={{color:'#29241c'}}/>
                <Area dataKey="penerimaan" name="Penerimaan" stroke="#08a96e" fill="url(#b25-income-glow)" strokeWidth={3} isAnimationActive={false} activeDot={{r:5,fill:'#0fbf83'}}/>
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartState>
      </ChartPanel>

      <ChartPanel tone="expense" title="Diagram Pengeluaran" description="Jenis pengeluaran dan keperluan terbesar" Icon={ChartPie}
        footer={spending&&<span>Total pengeluaran <strong>{rupiah(spending.total)}</strong> · {spending.expenseCount} catatan</span>}>
        <ChartState busy={expenses.isPending||options.loading||aliases.loading} error={categoriesError} empty={!spending||spending.total===0}>
          <div className="kf-overview-pie-layout">
            <ResponsiveContainer width="100%" height={222}>
              <PieChart>
                <Pie data={spending?.groups??[]} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={51} outerRadius={87} paddingAngle={3} stroke="#fffaf4" strokeWidth={3} isAnimationActive={false}>
                  {(spending?.groups??[]).map((item,i)=><Cell key={item.name} fill={COLORS[i%COLORS.length]}/>)}
                </Pie>
                <Tooltip formatter={v=>rupiah(Number(v??0))}/>
              </PieChart>
            </ResponsiveContainer>
            <MiniLegend items={spending?.groups??[]} total={spending?.total??0}/>
          </div>
          <div className="kf-overview-detail-list">
            <div className="kf-overview-detail-heading"><strong>Keperluan terbesar</strong><span>Nominal · Jumlah catatan</span></div>
            {(spending?.purposes??[]).slice(0,5).map((item,i)=><div className="kf-overview-purpose-item" key={item.name}>
              <span className="kf-overview-purpose-rank">{i+1}</span>
              <span className="kf-overview-purpose-label" title={item.name}>{item.name}<small>{item.count} catatan · {overviewPercent(item.value,spending?.total??0)}%</small></span>
              <strong className="tabular-nums">{rupiah(item.value)}</strong>
            </div>)}
            {(spending?.purposes.length??0)>5 && <p className="kf-overview-detail-more">+ {(spending?.purposes.length??0)-5} keperluan lainnya tercatat</p>}
          </div>
        </ChartState>
      </ChartPanel>

      <ChartPanel tone="transaction" title="Grafik Transaksi" description="Transaksi baru, Check-in aktual, dan setiap Extend" Icon={ChartColumn}
        footer={transactionData&&<span>Baru <strong>{transactionData.created}</strong> · Check-in <strong>{transactionData.checkedIn}</strong> · Extend <strong>{transactionData.extended}</strong> · Target 50 transaksi baru</span>}>
        <ChartState busy={trxPending} error={trxError} empty={!transactionData||transactionData.created+transactionData.checkedIn+transactionData.extended===0}>
          <InsightTiles items={[
            {label:'Transaksi Baru',value:String(transactionData?.created??0)},
            {label:'Check-in Aktual',value:String(transactionData?.checkedIn??0)},
            {label:'Extend',value:String(transactionData?.extended??0)},
            {label:'Hari Tersibuk',value:String(busiestDay?.transaksiBaru??0),detail:busiestDay?.label},
          ]}/>
          <div className="kf-overview-target">
            <div><strong>Target 50 transaksi baru</strong><span>{transactionData?.created??0} / {TRANSACTION_BENCHMARK} · {targetProgress}%</span></div>
            <div role="progressbar" aria-label="Pencapaian target 50 transaksi baru" aria-valuemin={0} aria-valuemax={50} aria-valuenow={Math.min(transactionData?.created??0,50)}
              className="kf-overview-target-track"><span style={{width:`${targetProgress}%`}}/></div>
          </div>
          <div className="kf-overview-chart-plot">
            <ResponsiveContainer width="100%" height={228}>
              <BarChart data={transactionData?.series??[]} margin={{top:12,right:9,left:1,bottom:4}} barGap={2}>
                <CartesianGrid stroke="#d9e3da" strokeDasharray="3 5" vertical={false}/>
                <XAxis dataKey="label" tick={{fontSize:10,fill:'#605a51'}} tickLine={false} axisLine={false} minTickGap={23}/>
                <YAxis width={34} domain={[0,transactionChartMax(transactionData?.series??[])]} allowDecimals={false} tick={{fontSize:10,fill:'#605a51'}} tickLine={false} axisLine={false}/>
                <ReferenceLine y={50} stroke="#dc9c18" strokeWidth={1.5} strokeDasharray="5 4" label={{value:'Target 50',position:'insideTopRight',fontSize:10,fill:'#9e751d'}}/>
                <Tooltip/>
                <Bar dataKey="transaksiBaru" name="Transaksi Baru" fill={TRANSACTION_COLORS.baru} radius={[5,5,0,0]} isAnimationActive={false}/>
                <Bar dataKey="checkIn" name="Check-in" fill={TRANSACTION_COLORS.checkin} radius={[5,5,0,0]} isAnimationActive={false}/>
                <Bar dataKey="extend" name="Extend" fill={TRANSACTION_COLORS.extend} radius={[5,5,0,0]} isAnimationActive={false}/>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="kf-overview-series-legend"><span>Transaksi Baru</span><span>Check-in</span><span>Extend</span></div>
        </ChartState>
      </ChartPanel>

      <ChartPanel tone="payment" title="Diagram Metode Pembayaran" description="Distribusi nominal pembayaran, termasuk pembayaran kombinasi" Icon={CreditCard}
        footer={methodData&&<span>Total pembayaran <strong>{rupiah(methodData.total)}</strong> · {methodData.paymentCount} komponen pembayaran tercatat</span>}>
        <ChartState busy={payments.isPending} error={payments.error} empty={!methodData||methodData.total===0}>
          <div className="kf-overview-pie-layout">
            <ResponsiveContainer width="100%" height={222}>
              <PieChart>
                <Pie data={methodData?.methods??[]} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={51} outerRadius={87} paddingAngle={3} stroke="#fffaf4" strokeWidth={3} isAnimationActive={false}>
                  {(methodData?.methods??[]).map((item,i)=><Cell key={item.name} fill={PAYMENT_COLORS[item.name]??COLORS[i%COLORS.length]}/>)}
                </Pie>
                <Tooltip formatter={v=>rupiah(Number(v??0))}/>
              </PieChart>
            </ResponsiveContainer>
            <MiniLegend items={methodData?.methods??[]} total={methodData?.total??0} withCount methodPalette/>
          </div>
          <div className="kf-overview-payment-feature">
            <span className="kf-overview-payment-feature-label">Metode nominal terbesar</span>
            <strong>{highestMethod?.name??'—'}</strong>
            <span>{rupiah(highestMethod?.value??0)} · {overviewPercent(highestMethod?.value??0,methodData?.total??0)}% dari penerimaan bruto</span>
          </div>
        </ChartState>
      </ChartPanel>
    </div>}
  </section>;
}