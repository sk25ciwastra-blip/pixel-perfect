// SYNTHETIC PRESENTATION FIXTURES ONLY. Never use as payroll, finance, attendance or production calculations.
export const PREVIEW_STAFF = [
  { id: 'a', name: 'Receptionist A', employeeCode: 'CONTOH-001', role: 'Receptionist', color: '#a57525' },
  { id: 'b', name: 'Receptionist B', employeeCode: 'CONTOH-002', role: 'Receptionist', color: '#d1a756' },
  { id: 'c', name: 'Housekeeping', employeeCode: 'CONTOH-003', role: 'Housekeeping', color: '#477d68' },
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
