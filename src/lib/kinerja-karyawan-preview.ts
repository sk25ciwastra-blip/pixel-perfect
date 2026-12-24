// SYNTHETIC PRESENTATION FIXTURES ONLY. Never use as payroll, finance, attendance or production calculations.
export const PREVIEW_STAFF = [
  { id: 'a', name: 'Receptionist A', employeeCode: 'CONTOH-001', role: 'Receptionist', color: '#b58a36' },
  { id: 'b', name: 'Receptionist B', employeeCode: 'CONTOH-002', role: 'Receptionist', color: '#4285c5' },
  { id: 'c', name: 'Housekeeping', employeeCode: 'CONTOH-003', role: 'Housekeeping', color: '#45977d' },
] as const;
export type StaffId = typeof PREVIEW_STAFF[number]['id'];
export type PreviewPeriod = '2026-11' | '2026-12' | '2027-01';
export const PREVIEW_PERIODS = [
  { id: '2026-11', label: 'November 2026', days: 30, status: 'FINAL' },
  { id: '2026-12', label: 'Desember 2026', days: 24, status: 'AKTIF' },
  { id: '2027-01', label: 'Januari 2027', days: 0, status: 'BELUM DIMULAI' },
] as const;
type Metrics = { revenue: number; transactions: number; tasks: number; commission: number };
export type PreviewDay = { date: string; status: 'FINAL' | 'BERJALAN'; a: Metrics; b: Metrics; c: Metrics };
const zero = (): Metrics => ({ revenue:0, transactions:0, tasks:0, commission:0 });
// Fictional prewritten daily examples; intentionally NOT a compensation formula.
const EXAMPLE_ROWS: Omit<PreviewDay,'date'|'status'>[] = [
  { a:{revenue:1500000,transactions:12,tasks:0,commission:196000}, b:{revenue:1300000,transactions:11,tasks:0,commission:196000}, c:{revenue:0,transactions:0,tasks:19,commission:140000} },
  { a:{revenue:1750000,transactions:14,tasks:0,commission:217000}, b:{revenue:1350000,transactions:10,tasks:0,commission:217000}, c:{revenue:0,transactions:0,tasks:21,commission:155000} },
  { a:{revenue:1900000,transactions:16,tasks:0,commission:190000}, b:zero(), c:{revenue:0,transactions:0,tasks:17,commission:95000} },
  { a:{revenue:1200000,transactions:10,tasks:0,commission:189000}, b:{revenue:1500000,transactions:13,tasks:0,commission:189000}, c:zero() },
  { a:zero(), b:{revenue:2300000,transactions:18,tasks:0,commission:322000}, c:{revenue:0,transactions:0,tasks:20,commission:115000} },
  { a:{revenue:1650000,transactions:13,tasks:0,commission:224000}, b:{revenue:1550000,transactions:12,tasks:0,commission:224000}, c:{revenue:0,transactions:0,tasks:22,commission:160000} },
];
export function previewDays(period: PreviewPeriod, through?: number): PreviewDay[] {
  const fixture = PREVIEW_PERIODS.find(p => p.id === period);
  if (!fixture) return [];
  const last = through === undefined ? fixture.days : Math.max(0,Math.min(fixture.days,Math.trunc(through)));
  return Array.from({length:last},(_,index) => {
    const row = EXAMPLE_ROWS[(index + (period === '2026-11' ? 2 : 0)) % EXAMPLE_ROWS.length]!;
    const open = period === '2026-12' && index === 23;
    // In-progress day shows work but deliberately does not count commission until a fictional final closing.
    const copy = (m: Metrics): Metrics => ({...m,commission:open?0:m.commission});
    return { date: period+'-'+String(index+1).padStart(2,'0'),status:open?'BERJALAN':'FINAL',a:copy(row.a),b:copy(row.b),c:copy(row.c) };
  });
}
export function previewTotals(rows: PreviewDay[], id: StaffId): Metrics {
  return rows.reduce((sum,row)=>{
    const m=row[id];return { revenue:sum.revenue+m.revenue,transactions:sum.transactions+m.transactions,tasks:sum.tasks+m.tasks,commission:sum.commission+(row.status==='FINAL'?m.commission:0) };
  },zero());
}
export function previewCommission(row: PreviewDay) {
  return row.status==='FINAL'?row.a.commission+row.b.commission+row.c.commission:0;
}

// Activity counters are fictional daily examples derived solely from fixture rows.
// They model the requested display, not real attribution, unique guests or compensation.
export function previewActivity(rows: PreviewDay[], id: StaffId) {
  const initial = {activeDays:0,newGuests:0,returningGuests:0,bookings:0,paidBookings:0,walkIns:0,
    overtime:0,extend:0,extraGuests:0,roomMoves:0,checkouts:0,cashCount:0,qrisCount:0,transferCount:0,
    cashAmount:0,qrisAmount:0,transferAmount:0,expenseCount:0,expenseEntries:0,expenseAmount:0,
    cleaned:0,linen:0,roomChecks:0,maintenanceReports:0};
  return rows.reduce((sum,row)=>{
    const m=row[id];
    if(id==='c'){
      if(!m.tasks)return sum;
      const linen=Math.floor(m.tasks/4);
      const roomChecks=Math.floor(m.tasks/5);
      const maintenanceReports=m.tasks>=21?1:0;
      return {...sum,activeDays:sum.activeDays+1,linen:sum.linen+linen,roomChecks:sum.roomChecks+roomChecks,
        maintenanceReports:sum.maintenanceReports+maintenanceReports,
        cleaned:sum.cleaned+m.tasks-linen-roomChecks-maintenanceReports};
    }
    if(!m.transactions)return sum;
    const n=m.transactions;
    const bookings=Math.floor(n/3), cashCount=Math.floor(n/2), qrisCount=Math.floor(n/3);
    const transferCount=n-cashCount-qrisCount+1; // sample mixed-method receipt
    const cashAmount=Math.round(m.revenue*.45/1000)*1000, qrisAmount=Math.round(m.revenue*.4/1000)*1000;
    const expenseCount=n>=13?2:1;
    return { ...sum,activeDays:sum.activeDays+1,newGuests:sum.newGuests+Math.floor(n/3),
      returningGuests:sum.returningGuests+n-Math.floor(n/3),bookings:sum.bookings+bookings,
      paidBookings:sum.paidBookings+Math.max(0,bookings-1),walkIns:sum.walkIns+n-bookings,
      overtime:sum.overtime+Math.floor(n/6),extend:sum.extend+Math.floor(n/5),
      extraGuests:sum.extraGuests+Math.floor(n/9),roomMoves:sum.roomMoves+(n>=15?1:0),
      checkouts:sum.checkouts+Math.max(0,n-2),cashCount:sum.cashCount+cashCount,
      qrisCount:sum.qrisCount+qrisCount,transferCount:sum.transferCount+transferCount,
      cashAmount:sum.cashAmount+cashAmount,qrisAmount:sum.qrisAmount+qrisAmount,
      transferAmount:sum.transferAmount+m.revenue-cashAmount-qrisAmount,
      expenseCount:sum.expenseCount+expenseCount,expenseEntries:sum.expenseEntries+expenseCount+(n>=16?1:0),
      expenseAmount:sum.expenseAmount+expenseCount*25000};
  },initial);
}

// Extra display fixtures only; durations and complaints are invented, never operational measurements.
export function previewHousekeeping(rows: PreviewDay[]) {
  let cleaned=0,linen=0,minutes=0,complaints=0;
  for(const row of rows){
    const m=previewActivity([row],'c');
    cleaned+=m.cleaned;linen+=m.linen;
    const day=Number(row.date.slice(-2));
    minutes+=m.cleaned*(21+day%8);
    complaints+=m.cleaned>0&&day%7===0?1:0;
  }
  return {cleaned,linen,averageMinutes:cleaned?Math.round(minutes/cleaned):null,complaints};
}
export function previewFinance(rows: PreviewDay[]){
  const gross=PREVIEW_STAFF.reduce((sum,s)=>sum+previewTotals(rows,s.id).revenue,0);
  const commission=rows.reduce((sum,r)=>sum+previewCommission(r),0);
  const expense=previewActivity(rows,'a').expenseAmount+previewActivity(rows,'b').expenseAmount;
  return {gross,commission,expense,net:gross-commission-expense};
}
export type RecordHolder={id:StaffId|'team';name:string;date:string;endDate:string;value:number;members?:StaffId[]};
export type AchievementScore=RecordHolder;
/** All-time podium ranks distinct participant/period achievements, including repeat winners.
 * Earliest achievement wins ties; same participant/period cannot claim two slots. */
export function rankAchievementScores(scores:AchievementScore[]){
  const distinct=new Map<string,AchievementScore>();
  for(const s of scores){
    if(!Number.isFinite(s.value)||s.value<=0)continue;
    const key=[s.id,s.date,s.endDate].join(':');
    // Snapshot identity is immutable; ignore an accidental repeat of the same period.
    if(!distinct.has(key))distinct.set(key,s);
  }
  const chronological=[...distinct.values()].sort((a,b)=>a.endDate.localeCompare(b.endDate)||a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const history:RecordHolder[]=[];
  for(const score of chronological)if(score.value>(history.at(-1)?.value??0))history.push(score);
  const ranking=[...chronological].sort((a,b)=>b.value-a.value||a.endDate.localeCompare(b.endDate)||a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  return {ranking,history};
}
type RecordGroup='Harian'|'Mingguan'|'Bulanan'|'Produktivitas dan Tamu';
export function previewAchievements(period:PreviewPeriod,through:number){
  const selected=PREVIEW_PERIODS.findIndex(p=>p.id===period);
  const history=PREVIEW_PERIODS.slice(0,selected+1).flatMap(p=>previewDays(p.id,p.id===period?through:p.days));
  const days=history.filter(r=>r.status==='FINAL').map(r=>[r]);
  const weeks=new Map<string,PreviewDay[]>(), months=new Map<string,PreviewDay[]>();
  for(const r of history.filter(r=>r.status==='FINAL')){
    const date=new Date(r.date+'T00:00:00Z');
    date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));
    const week=date.toISOString().slice(0,10),month=r.date.slice(0,7);
    weeks.set(week,[...(weeks.get(week)??[]),r]);
    months.set(month,[...(months.get(month)??[]),r]);
  }
  const completedWeeks=[...weeks.values()].filter(w=>w.length===7);
  const completedMonths=[...months.entries()].filter(([key,m])=>{const [y,n]=key.split('-').map(Number);return m.length===new Date(Date.UTC(y!,n!,0)).getUTCDate();}).map(([,m])=>m);
  const individual=(r:PreviewDay[],id:StaffId)=>previewTotals(r,id).revenue;
  const team=(r:PreviewDay[])=>individual(r,'a')+individual(r,'b');
  const rec=['a','b'] as StaffId[], hk=['c'] as StaffId[], both=['a'] as StaffId[];
  const categories:{id:string;title:string;group:RecordGroup;money:boolean;team:boolean;windows:PreviewDay[][];measure:(r:PreviewDay[],id:StaffId)=>number;eligible:StaffId[]}[]=[
    ...([{id:'revenue',label:'Harian',windows:days},{id:'weekly',label:'Mingguan',windows:completedWeeks},{id:'monthly',label:'Bulanan',windows:completedMonths}] as const).flatMap(({id,label,windows})=>[
      {id:id+'-individual',title:'Omzet Individu '+label+' Tertinggi',group:label,money:true,team:false,windows,measure:individual,eligible:rec},
      {id:id+'-team',title:'Omzet Tim '+label+' Tertinggi',group:label,money:true,team:true,windows,measure:team,eligible:both},
    ]),
    {id:'new-guests',title:'Tamu Baru Terbanyak dalam Sebulan',group:'Produktivitas dan Tamu',money:false,team:false,windows:completedMonths,measure:(r,id)=>previewActivity(r,id).newGuests,eligible:rec},
    {id:'transactions',title:'Transaksi Individu Harian Terbanyak',group:'Produktivitas dan Tamu',money:false,team:false,windows:days,measure:(r,id)=>previewTotals(r,id).transactions,eligible:rec},
    {id:'cleaned',title:'Pembersihan Kamar Harian Terbanyak',group:'Produktivitas dan Tamu',money:false,team:false,windows:days,measure:r=>previewHousekeeping(r).cleaned,eligible:hk},
    {id:'linen',title:'Penggantian Sprei Harian Terbanyak',group:'Produktivitas dan Tamu',money:false,team:false,windows:days,measure:r=>previewHousekeeping(r).linen,eligible:hk},
    {id:'extend',title:'Perpanjangan Menginap Harian Terbanyak',group:'Produktivitas dan Tamu',money:false,team:false,windows:days,measure:(r,id)=>previewActivity(r,id).extend,eligible:rec},
    {id:'booking',title:'Booking Harian Terbanyak',group:'Produktivitas dan Tamu',money:false,team:false,windows:days,measure:(r,id)=>previewActivity(r,id).bookings,eligible:rec},
  ];
  return categories.map(cat=>{
    const scores:AchievementScore[]=[];
    for(const window of cat.windows)for(const id of cat.eligible){
      const score=cat.measure(window,id);
      scores.push({id:cat.team?'team':id,name:cat.team?'Tim Baturaden 25':PREVIEW_STAFF.find(s=>s.id===id)!.name,date:window[0]!.date,endDate:window.at(-1)!.date,value:score,...(cat.team?{members:PREVIEW_STAFF.filter(s=>previewActivity(window,s.id).activeDays>0).map(s=>s.id)}:{})});
    }
    const {ranking,history:recordHistory}=rankAchievementScores(scores);
    const winner=ranking[0];
    return {id:cat.id,title:cat.title,group:cat.group,money:cat.money,value:winner?.value??0,holders:winner?[winner]:[],ranking,recordHistory};
  });
}
/** Hall of Fame is independent of the monthly page filters. All available fixtures, not wall-clock fabricated data. */
export function previewHallOfFame(){
  const latest=[...PREVIEW_PERIODS].reverse().find(p=>p.days>0)!;
  return previewAchievements(latest.id,latest.days);
}
export function previewSalary(period:PreviewPeriod,rows:PreviewDay[],id:StaffId){
  const month=PREVIEW_PERIODS.find(p=>p.id===period)!;
  const [year,m]=period.split('-').map(Number);
  const issuance=new Date(Date.UTC(year!,m!,1)).toISOString().slice(0,10);
  const issued=month.status==='FINAL'&&rows.length===month.days;
  const commission=previewTotals(rows,id).commission;
  // The demo's payment balance is not a payroll ledger: historical month is paid,
  // active month assumes all previous FINAL examples except the latest one were paid.
  const finals=rows.filter(r=>r.status==='FINAL');
  const paid=month.status==='FINAL'?commission:previewTotals(finals.slice(0,-1),id).commission;
  return {issuance,issued,commission,bonus:0,adjustment:0,net:commission,paid,remaining:commission-paid,activeDays:previewActivity(rows,id).activeDays};
}
