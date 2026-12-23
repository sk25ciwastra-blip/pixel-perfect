// SYNTHETIC PRESENTATION FIXTURES ONLY. Never use as payroll, finance, attendance or production calculations.
export const PREVIEW_STAFF = [
  { id: 'a', name: 'Receptionist A', role: 'Receptionist', color: '#a57525' },
  { id: 'b', name: 'Receptionist B', role: 'Receptionist', color: '#d1a756' },
  { id: 'c', name: 'Housekeeping', role: 'Housekeeping', color: '#477d68' },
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
