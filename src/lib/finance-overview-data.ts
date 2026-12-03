/** Keuangan → Ringkasan: read-only WIB aggregation.
 * These totals are activity metrics, not financial closing/omzet/commission.
 * No source record is modified, and a failed query must never become zero.
 */
export type OverviewPeriod = 'Harian' | 'Mingguan' | 'Bulanan';
export type OverviewRange = { startIso: string; endIso: string; keys: string[]; labels: string[]; subtitle: string };
export type OverviewMoneyRow = { id: string; created_at: string; amount: number; method?: string; category?: string; note?: string | null; transaction_id?: string | null };
export type OverviewTransactionRow = { id: string; created_at: string; started_at?: string | null };
export type OverviewExtendRow = { id: string; created_at: string };

const HOUR=3_600_000;
const DAY=24*HOUR;
function isoDay(date: Date) { return date.toISOString().slice(0,10); }
function validatedDate(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Tanggal harus yyyy-mm-dd');
  const y=Number(day.slice(0,4)),m=Number(day.slice(5,7)),d=Number(day.slice(8,10));
  const date=new Date(Date.UTC(y,m-1,d));
  if (y<2020 || y>2100 || isoDay(date)!==day) throw new Error('Tanggal WIB tidak valid');
  return date;
}
export function overviewPeriodWib(period: OverviewPeriod, anchorDay: string): OverviewRange {
  const date=validatedDate(anchorDay);
  const y=date.getUTCFullYear(), m=date.getUTCMonth();
  const mondayOffset=(date.getUTCDay()+6)%7;
  const startCalendar = period==='Harian' ? date
    : period==='Mingguan' ? new Date(date.getTime()-mondayOffset*DAY)
    : new Date(Date.UTC(y,m,1));
  const endCalendar = period==='Harian' ? new Date(startCalendar.getTime()+DAY)
    : period==='Mingguan' ? new Date(startCalendar.getTime()+7*DAY)
    : new Date(Date.UTC(y,m+1,1));
  const keys:string[]=[];
  const labels:string[]=[];
  if (period==='Harian') {
    for(let h=0;h<24;h++){keys.push(`${anchorDay}T${String(h).padStart(2,'0')}`);labels.push(`${String(h).padStart(2,'0')}.00`);}
  } else {
    for(let t=startCalendar.getTime();t<endCalendar.getTime();t+=DAY){
      const d=new Date(t); keys.push(isoDay(d));
      labels.push(d.toLocaleDateString('id-ID',{timeZone:'UTC',weekday:period==='Mingguan'?'short':undefined,day:'2-digit',month:period==='Bulanan'?undefined:'short'}));
    }
  }
  const start=isoDay(startCalendar),end=isoDay(endCalendar);
  const startIso=new Date(`${start}T00:00:00+07:00`).toISOString();
  const endIso=new Date(`${end}T00:00:00+07:00`).toISOString();
  const subtitle=period==='Harian' ? `${anchorDay} · WIB`
    : `${start}–${isoDay(new Date(endCalendar.getTime()-DAY))} · WIB`;
  return {startIso,endIso,keys,labels,subtitle};
}
export function overviewKeyWib(dateValue: string, period: OverviewPeriod) {
  const timestamp=Date.parse(dateValue);
  if (!Number.isFinite(timestamp)) throw new Error('Waktu transaksi tidak valid');
  const local=new Date(timestamp+7*HOUR).toISOString();
  return period==='Harian' ? local.slice(0,13) : local.slice(0,10);
}
function safeAmount(input: number) {
  const value=Number(input);
  if (!Number.isFinite(value) || value<0) throw new Error('Nominal tidak valid; grafik tidak dapat diverifikasi');
  return value;
}
export type OverviewPoint={key:string;label:string;penerimaan:number;transaksiBaru:number;checkIn:number;extend:number};
export function emptyOverviewSeries(range: OverviewRange): OverviewPoint[] {
  return range.keys.map((key,i)=>({key,label:range.labels[i]??key,penerimaan:0,transaksiBaru:0,checkIn:0,extend:0}));
}
function addToSeries(rows: OverviewPoint[], at: string, period: OverviewPeriod, field:'penerimaan'|'transaksiBaru'|'checkIn'|'extend',value=1) {
  const key=overviewKeyWib(at,period);
  const found=rows.find(row=>row.key===key);
  if(found) found[field]+=value;
}
export function paymentOverview(rows:ReadonlyArray<OverviewMoneyRow>,range:OverviewRange,period:OverviewPeriod) {
  const series=emptyOverviewSeries(range);
  const methods=new Map<string,number>();
  const methodTransactionIds=new Map<string,Set<string>>();
  let total=0;
  for(const payment of rows) {
    const amount=safeAmount(payment.amount);
    total+=amount;
    addToSeries(series,payment.created_at,period,'penerimaan',amount);
    const original=(payment.method??'').trim().toUpperCase();
    const method=original==='CASH'?'Cash':original==='QRIS'?'QRIS':original==='TRANSFER'?'Transfer':'Lainnya';
    methods.set(method,(methods.get(method)??0)+amount);
    const ids=methodTransactionIds.get(method)??new Set<string>();
    ids.add(payment.transaction_id||payment.id);
    methodTransactionIds.set(method,ids);
  }
  return {series,total,paymentCount:rows.length,methods:[...methods].map(([name,value])=>({
    name,value,count:methodTransactionIds.get(name)?.size??0
  })).sort((a,b)=>b.value-a.value)};
}
export function expenseOverview(
  rows:ReadonlyArray<OverviewMoneyRow>,
  nameForCategory:(raw:string)=>string,
  purposeForNote?:(note:string | null | undefined)=>string,
) {
  const groups=new Map<string,number>();
  const purposes=new Map<string,{value:number;count:number}>();
  let total=0;
  for (const expense of rows) {
    const amount=safeAmount(expense.amount);
    const name=nameForCategory(expense.category??'').trim()||'Tidak dikategorikan';
    groups.set(name,(groups.get(name)??0)+amount);
    if(purposeForNote){
      const purpose=purposeForNote(expense.note).trim()||'Tidak dicatat';
      const old=purposes.get(purpose)??{value:0,count:0};
      purposes.set(purpose,{value:old.value+amount,count:old.count+1});
    }
    total+=amount;
  }
  return {
    total,expenseCount:rows.length,
    groups:[...groups].map(([name,value])=>({name,value})).sort((a,b)=>b.value-a.value),
    purposes:[...purposes].map(([name,data])=>({name,...data}))
      .sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name,'id-ID')),
  };
}
export function overviewPercent(value:number,total:number) {
  return total>0 ? Math.round(value/total*100) : 0;
}
export const TRANSACTION_BENCHMARK=50;
export function transactionChartMax(points:ReadonlyArray<OverviewPoint>) {
  const max=Math.max(0,...points.map(p=>Math.max(p.transaksiBaru,p.checkIn,p.extend)));
  return Math.max(TRANSACTION_BENCHMARK,Math.ceil(max/10)*10);
}
export function transactionOverview(
 range:OverviewRange,period:OverviewPeriod,
 created:ReadonlyArray<OverviewTransactionRow>,
 checkedIn:ReadonlyArray<OverviewTransactionRow>,
 extended:ReadonlyArray<OverviewExtendRow>,
) {
  const series=emptyOverviewSeries(range);
  for(const trx of created) addToSeries(series,trx.created_at,period,'transaksiBaru');
  for(const trx of checkedIn) if(trx.started_at) addToSeries(series,trx.started_at,period,'checkIn');
  for(const e of extended) addToSeries(series,e.created_at,period,'extend');
  return {series,created:created.length,checkedIn:checkedIn.length,extended:extended.length};
}
