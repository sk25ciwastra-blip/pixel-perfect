import { useEffect, useState } from 'react';
import { BarChart3, CalendarDays, ClipboardCheck, Coins, Info, ReceiptText, TrendingUp, Eye, Wallet, Users, BedDouble, CalendarCheck, NotebookPen, Brush, Trophy, Banknote, Clock3, MessageSquareWarning, Download, FileText } from 'lucide-react';
import { PremiumSelect } from '@/components/premium-select';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog';
import { createSalaryPreviewPdf } from '@/lib/kinerja-salary-preview-pdf';
import podiumGold from '@/assets/hall-of-fame-podium.webp';
import stageGold from '@/assets/hall-of-fame-stage.webp';
import laurelGold from '@/assets/hall-of-fame-laurel.webp';
import teamPhoto from '@/assets/header-kinerja-karyawan.jpg';
import { PREVIEW_PERIODS, PREVIEW_STAFF, previewDays, previewTotals, previewCommission, previewActivity, previewHousekeeping, previewFinance, previewHallOfFame, previewSalary, type RecordHolder, type PreviewPeriod, type StaffId } from '@/lib/kinerja-karyawan-preview';
// Reuse the same finance presentation layer, not finance data or handlers.
import '@/components/tim-akses.css';
import '@/components/keuangan.css';
import '@/components/keuangan-tim-akses.css';
import '@/components/keuangan-ringkasan-grafik.css';
import '@/components/kinerja-karyawan-preview.css';

const rupiah = (n:number) => 'Rp '+n.toLocaleString('id-ID');
const angka = (n:number) => n.toLocaleString('id-ID');
const labelDate = (iso:string) => new Date(iso+'T00:00:00+07:00').toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric'});
type PreviewRows=ReturnType<typeof previewDays>;
const PAYMENT_COLORS=['#31896e','#3979b6','#8666af'];
const receptionists=PREVIEW_STAFF.filter(s=>s.id!=='c');
function ChartPanel({title,icon:Icon,children}:{title:string;icon:typeof BarChart3;children:React.ReactNode}){
  return <section className="ta-isi kk-analytics-panel" aria-label={title}><header className="kk-analytics-heading"><span className="ikon-bulat"><Icon size={18}/></span><h3>{title}</h3></header>{children}</section>;
}
function RevenueTrend({rows}:{rows:PreviewRows}){
  const [selected,setSelected]=useState(Math.max(0,rows.length-1));
  const index=Math.min(selected,rows.length-1);
  const upper=Math.max(1000000,Math.ceil(Math.max(0,...rows.map(r=>r.a.revenue+r.b.revenue))/1000000)*1000000);
  const step=356/Math.max(1,rows.length),width=Math.min(27,step*.72);
  const x=(i:number)=>54+step*(i+.5);
  const y=(n:number)=>132-n/upper*112;
  const record=rows[index];
  const ticks=rows.map((_,i)=>i).filter(i=>i===0||i===rows.length-1||(i+1)%5===0&&i<rows.length-2);
  return <ChartPanel title="Grafik Omzet Harian" icon={TrendingUp}>
    {record?<><div className="kk-chart-key">{receptionists.map(s=><span key={s.id}><i style={{background:s.color}}/>{s.name}</span>)}</div>
    <svg className="kk-trend-svg" viewBox="0 0 420 156" aria-label="Grafik batang omzet harian gabungan receptionist">
      {[0,1,2,3,4].map(i=>{const n=upper*i/4;return <g key={i}><line x1="54" x2="410" y1={y(n)} y2={y(n)} className="kk-grid-line"/><text x="48" y={y(n)+3} textAnchor="end">{n===0?'Rp 0':(n/1e6).toLocaleString('id-ID')+' jt'}</text></g>})}
      {rows.map((r,i)=><g key={r.date} tabIndex={0} role="button" aria-pressed={i===index} aria-label={labelDate(r.date)+': '+receptionists.map(s=>s.name+' '+rupiah(r[s.id].revenue)).join(', ')} onMouseEnter={()=>setSelected(i)} onFocus={()=>setSelected(i)} onClick={()=>setSelected(i)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(i)}}}>
        <rect className="kk-day-hit" x={x(i)-step/2} y="12" width={step} height="122" rx="3" fill={i===index?'#b58a3622':'transparent'}/>
        <rect x={x(i)-width/2} y={y(r.a.revenue)} width={width} height={132-y(r.a.revenue)} fill={PREVIEW_STAFF[0].color} pointerEvents="none"/>
        <rect x={x(i)-width/2} y={y(r.a.revenue+r.b.revenue)} width={width} height={y(r.a.revenue)-y(r.a.revenue+r.b.revenue)} fill={PREVIEW_STAFF[1].color} pointerEvents="none"/>
        <title>{labelDate(r.date)} · Total {rupiah(r.a.revenue+r.b.revenue)}</title>
      </g>)}
      {ticks.map(i=><text key={i} x={x(i)} y="149" textAnchor="middle">{rows[i]!.date.slice(-2)}</text>)}
    </svg>
    <div className="kk-trend-date"><label>Tanggal omzet <PremiumSelect aria-label="Tanggal detail omzet" value={String(index)} onChange={e=>setSelected(Number(e.target.value))}>{rows.map((r,i)=><option key={r.date} value={String(i)}>{labelDate(r.date)}</option>)}</PremiumSelect></label></div>
    <div className="kk-trend-detail" aria-live="polite"><span className="kk-selected-date">{labelDate(record.date)}</span><div><small>Total omzet tim</small><strong>{rupiah(record.a.revenue+record.b.revenue)}</strong></div>{receptionists.map(s=><div key={s.id}><small><i style={{background:s.color}}/>{s.name}</small><strong>{rupiah(record[s.id].revenue)}</strong></div>)}</div></>:<p className="kk-chart-empty">Belum ada omzet pada periode ini.</p>}
  </ChartPanel>;
}
function PaymentChart({rows}:{rows:PreviewRows}){
  const a=previewActivity(rows,'a'),b=previewActivity(rows,'b');
  const parts=[{name:'Cash',value:a.cashAmount+b.cashAmount},{name:'QRIS',value:a.qrisAmount+b.qrisAmount},{name:'Transfer',value:a.transferAmount+b.transferAmount}];
  const total=parts.reduce((n,p)=>n+p.value,0);
  let cumulative=0;
  const stops=parts.map((p,i)=>{const start=cumulative;cumulative+=total?p.value/total*100:0;return PAYMENT_COLORS[i]+' '+start+'% '+cumulative+'%'});
  return <ChartPanel title="Komposisi pembayaran" icon={Wallet}><div className="kk-payment-layout"><div className="kk-donut" role="img" aria-label={parts.map(p=>p.name+' '+rupiah(p.value)).join(', ')} style={{background:total?'conic-gradient('+stops.join(',')+')':'var(--premium-line)'}}><div><strong>{total?(total/1e6).toLocaleString('id-ID',{maximumFractionDigits:2})+' jt':'Rp 0'}</strong><small>Penerimaan</small></div></div><div className="kk-payment-legend">{parts.map((p,i)=><div key={p.name} title={p.name+': '+rupiah(p.value)}><span><i style={{background:PAYMENT_COLORS[i]}}/>{p.name}</span><strong>{rupiah(p.value)}</strong><small>{total?(p.value/total*100).toLocaleString('id-ID',{maximumFractionDigits:1}):0}%</small></div>)}</div></div></ChartPanel>;
}
function HkChart({rows}:{rows:PreviewRows}){
  const m=previewHousekeeping(rows);
  return <ChartPanel title="Aktivitas Housekeeping" icon={Brush}><div className="kk-hk-metrics">
    {([['Bersihkan kamar',angka(m.cleaned),Brush,'#31896e'],['Penggantian sprei',angka(m.linen),BedDouble,'#3979b6'],['Rata-rata waktu bersih',m.averageMinutes===null?'—':m.averageMinutes+' menit',Clock3,'#a57525'],['Komplain kebersihan',angka(m.complaints),MessageSquareWarning,'#a84d62']] as const).map(([label,value,Icon,color])=><div key={label}><span style={{color}}><Icon size={19}/></span><div><p>{label}</p><strong>{value}</strong></div></div>)}
  </div></ChartPanel>;
}
type Staff=typeof PREVIEW_STAFF[number];
function StaffIdentity({staff}:{staff:Staff}){
  return <div className="kk-person"><span role="img" aria-label={'Foto ilustrasi '+staff.name} className={'kk-portrait kk-portrait-'+staff.id} style={{backgroundImage:`url(${teamPhoto})`}}/><div><h3>{staff.name}</h3><p>{staff.role}</p><span className="kk-employee-id">{staff.employeeCode}</span></div></div>;
}
type Metric=[string,string|number];
function MetricPanel({title,icon:Icon,items}:{title:string;icon:typeof BarChart3;items:Metric[]}){
  return <section className="kk-detail-panel"><h3><Icon size={18} aria-hidden="true"/>{title}</h3><dl>{items.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{typeof value==='number'?angka(value):value}</dd></div>)}</dl></section>;
}
function StaffPerformanceDialog({staff,rows,periodLabel,open,onClose}:{staff:Staff;rows:ReturnType<typeof previewDays>;periodLabel:string;open:boolean;onClose:()=>void}){
  const totals=previewTotals(rows,staff.id),m=previewActivity(rows,staff.id),hk=staff.id==='c';
  return <Dialog open={open} onOpenChange={v=>{if(!v)onClose()}}>
    <DialogContent className="kk-detail-dialog" hideCloseButton>
      <header className="kk-detail-header"><div><DialogTitle>Detail Kinerja Karyawan</DialogTitle><DialogDescription>{periodLabel} · {rows.length?('sampai '+labelDate(rows[rows.length-1]!.date)):'Belum ada data'} · Data contoh</DialogDescription></div><DialogClose asChild><button type="button" aria-label="Tutup detail" className="kk-close">✕</button></DialogClose></header>
      <div className="kk-detail-body">
        <div className="kk-detail-identity"><StaffIdentity staff={staff}/><span className="kk-tag">SIMULASI</span></div>
        <div className="kk-detail-kpis">
          {(!hk?[['Total omzet',rupiah(totals.revenue)],['Total transaksi',angka(totals.transactions)]]:[['Total pekerjaan',angka(totals.tasks)]]).concat([['Total komisi FINAL',rupiah(totals.commission)],['Hari aktif contoh',angka(m.activeDays)]]).map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}
        </div>
        <div className="kk-detail-grid">
        {hk?<MetricPanel icon={Brush} title="Rincian pekerjaan HK" items={ [['Kamar selesai dibersihkan',m.cleaned],['Penggantian sprei',m.linen],['Rata-rata waktu bersih',previewHousekeeping(rows).averageMinutes===null?'—':previewHousekeeping(rows).averageMinutes+' menit'],['Komplain kebersihan',previewHousekeeping(rows).complaints],['Pemeriksaan kamar',m.roomChecks],['Laporan perawatan',m.maintenanceReports]] }/>:<>
          <MetricPanel icon={Users} title="Tamu" items={ [['Tamu baru',m.newGuests],['Tamu lama',m.returningGuests]] }/>
          <MetricPanel icon={CalendarCheck} title="Booking & check-in" items={ [['Booking dibuat',m.bookings],['Booking lunas',m.paidBookings],['Check-in langsung',m.walkIns],['Check-out',m.checkouts]] }/>
          <MetricPanel icon={BedDouble} title="Aktivitas menginap" items={ [['Overtime',m.overtime],['Extend',m.extend],['Tambah tamu',m.extraGuests],['Pindah kamar',m.roomMoves]] }/>
          <MetricPanel icon={Wallet} title="Penerimaan pembayaran" items={ [['Cash · jumlah penerimaan',m.cashCount],['Cash · nominal',rupiah(m.cashAmount)],['QRIS · jumlah penerimaan',m.qrisCount],['QRIS · nominal',rupiah(m.qrisAmount)],['Transfer · jumlah penerimaan',m.transferCount],['Transfer · nominal',rupiah(m.transferAmount)]] }/>
          <MetricPanel icon={ReceiptText} title="Pengeluaran" items={ [['Pengeluaran dilakukan',m.expenseCount],['Pencatatan pengeluaran',m.expenseEntries],['Total nominal pengeluaran',rupiah(m.expenseAmount)]] }/>
        </>}
        <section className="kk-detail-panel kk-detail-notes"><h3><NotebookPen size={18}/>Catatan evaluasi</h3><p>{rows.length?'Belum ada catatan evaluasi pada data contoh.':'Belum ada aktivitas pada periode contoh ini.'}</p></section>
        </div>
        <p className="kk-detail-footnote">Ilustrasi identitas dan seluruh angka adalah simulasi. {hk?'Hari aktif bukan data absensi.':'Penerimaan per metode dapat lebih banyak dari transaksi karena pembayaran gabungan. Tamu baru/lama adalah contoh pencatatan, bukan jumlah tamu unik.'}</p>
      </div>
      <footer className="kk-detail-footer"><DialogClose asChild><Button variant="outline">Tutup</Button></DialogClose></footer>
    </DialogContent>
  </Dialog>;
}
export function KinerjaKaryawanPreview() {
  const [period,setPeriod]=useState<PreviewPeriod>('2026-12');
  const [day,setDay]=useState(24);
  const [tab,setTab]=useState<'ringkasan'|'riwayat'|'achievement'|'salary'>('ringkasan');
  const [filter,setFilter]=useState<StaffId|'semua'>('semua');
  const [historyDate,setHistoryDate]=useState<string|null>(null);
  const [salaryStaff,setSalaryStaff]=useState<Staff|null>(null);
  const [detailStaff,setDetailStaff]=useState<Staff|null>(null);
  const config=PREVIEW_PERIODS.find(p=>p.id===period)!;
  const rows=previewDays(period,day);
  const totals=PREVIEW_STAFF.map(staff=>({...staff,...previewTotals(rows,staff.id)}));
  const teamRevenue=totals.reduce((sum,m)=>sum+m.revenue,0);
  const teamCommission=totals.reduce((sum,m)=>sum+m.commission,0);
  const last=rows.at(-1);
  const finance=previewFinance(rows);
  function selectPeriod(value:string) {
    const next=PREVIEW_PERIODS.find(p=>p.id===value);
    if(!next)return;
    setPeriod(next.id);setDay(next.days);setFilter('semua');setHistoryDate(null);setDetailStaff(null);setSalaryStaff(null);
  }
  const previousPeriod=PREVIEW_PERIODS[PREVIEW_PERIODS.findIndex(p=>p.id===period)-1];
  const previous=previousPeriod&&rows.length&&previousPeriod.days>=rows.length?previewDays(previousPeriod.id,rows.length):null;
  const previousTotal=previous?PREVIEW_STAFF.map(s=>previewTotals(previous,s.id)):null;
  const currentFinalDays=rows.filter(r=>r.status==='FINAL').length;
  const previousFinal=previous?previous.slice(0,currentFinalDays):null;
  function comparison(value:number,prior:number|null|undefined,format:(n:number)=>string){
    if(prior==null)return 'Belum ada pembanding';
    const diff=value-prior;
    return <span className="kk-comparison" data-direction={diff>0?'up':diff<0?'down':'same'}>{diff>0?'↑ +':diff<0?'↓ −':'='}{format(Math.abs(diff))} vs bulan lalu</span>;
  }
  return <section className="kf-halaman kk-preview" aria-label="Pratinjau Kinerja Karyawan" data-kinerja-preview>
    <nav className="kf-tabs kk-nav" aria-label="Bagian Kinerja Karyawan">
      <Button type="button" variant="outline" aria-pressed={tab==='ringkasan'} onClick={()=>{setFilter('semua');setTab('ringkasan');}}><BarChart3 size={17}/>Ringkasan</Button>
      <Button type="button" variant="outline" aria-pressed={tab==='riwayat'} onClick={()=>setTab('riwayat')}><ClipboardCheck size={17}/>Riwayat Komisi</Button>
      <Button type="button" variant="outline" aria-pressed={tab==='achievement'} onClick={()=>setTab('achievement')}><Trophy size={17}/>Achievement</Button>
      <Button type="button" variant="outline" aria-pressed={tab==='salary'} onClick={()=>setTab('salary')}><Banknote size={17}/>Salary</Button>
    </nav>
    <div className="kk-note" role="note"><span className="kk-preview-label"><Info size={14} aria-hidden="true"/> DATA CONTOH</span><p>Pratinjau desain. Angka, tanggal dan nama di bawah adalah simulasi; bukan transaksi, absensi atau komisi sebenarnya.</p></div>
    {tab!=='achievement'&&<div className="kf-overview-period kk-controls">
      <label><CalendarDays size={16}/> Periode
        <PremiumSelect aria-label="Periode contoh" value={period} onChange={e=>selectPeriod(e.target.value)}>
          {PREVIEW_PERIODS.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}
        </PremiumSelect>
      </label>
      <label>Simulasi sampai tanggal
        <PremiumSelect aria-label="Tanggal simulasi" value={String(day)} disabled={config.days===0} onChange={e=>{setDay(Number(e.target.value));setHistoryDate(null);}}>
          {config.days===0?<option value="0">Belum ada data</option>:Array.from({length:config.days},(_,idx)=><option key={idx+1} value={String(idx+1)}>{labelDate(period+'-'+String(idx+1).padStart(2,'0'))}</option>)}
        </PremiumSelect>
      </label>
      <div className="kk-status"><span className="kk-tag" data-final={config.status==='FINAL'&&day===config.days}>{config.status==='FINAL'&&day<config.days?'SIMULASI BERJALAN':config.status}</span><span>{last?'Sampai '+labelDate(last.date):'Awal periode baru'}</span></div>
    </div>}
    {tab==='ringkasan'?<>
    <div className="ta-ringkasan kk-kpis">
      <section className="ta-kpi"><TrendingUp/><div><p>Pendapatan Kotor</p><strong>{rupiah(teamRevenue)}</strong><small>{comparison(teamRevenue,previousTotal?.reduce((n,s)=>n+s.revenue,0),rupiah)}</small></div></section>
      <section className="ta-kpi"><ReceiptText/><div><p>Total Transaksi</p><strong>{angka(totals.reduce((n,s)=>n+s.transactions,0))}</strong><small>{comparison(totals.reduce((n,s)=>n+s.transactions,0),previousTotal?.reduce((n,s)=>n+s.transactions,0),angka)}</small></div></section>
      <section className="ta-kpi"><Coins/><div><p>Total Komisi</p><strong>{rupiah(teamCommission)}</strong><small>{comparison(teamCommission,previousFinal?.reduce((n,r)=>n+previewCommission(r),0),rupiah)}</small></div></section>
      <section className="ta-kpi"><Wallet/><div><p>Pendapatan Bersih (contoh)</p><strong>{rupiah(finance.net)}</strong><small>Kotor − komisi FINAL − biaya contoh</small></div></section>
    </div>
    {previous&&<p className="kk-comparison-note">Pembanding: {previousPeriod?.label} sampai tanggal {rows.length}; komisi membandingkan {currentFinalDays} hari FINAL.</p>}
      <div className="kk-analytics-grid kk-overview-grid">
        <RevenueTrend key={period+'-'+day} rows={rows}/>
        <PaymentChart rows={rows}/>
        <HkChart rows={rows}/>
      </div>
      <section className="ta-isi kk-summary-table">
        <header className="kk-analytics-heading"><span className="ikon-bulat"><Users size={18}/></span><h3>Ringkasan Kinerja Tim</h3></header>
        <div className="ta-table-scroll"><table className="ta-table" aria-label="Ringkasan kinerja per karyawan"><thead><tr><th>Karyawan</th><th>Omzet</th><th>Transaksi</th><th>Pekerjaan HK</th><th>Komisi FINAL</th><th>Detail</th></tr></thead><tbody>{totals.map(s=><tr key={s.id} className="kk-card"><td data-label="Karyawan"><StaffIdentity staff={s}/></td><td data-label="Omzet"><span className="kk-cell-card">{s.id==='c'?'—':rupiah(s.revenue)}</span></td><td data-label="Transaksi"><span className="kk-cell-card">{s.id==='c'?'—':angka(s.transactions)}</span></td><td data-label="Pekerjaan HK"><span className="kk-cell-card">{s.id==='c'?angka(s.tasks):'—'}</span></td><td data-label="Komisi FINAL"><strong className="kk-cell-card kk-cell-commission">{rupiah(s.commission)}</strong></td><td data-label="Detail"><div className="ta-actions"><Button type="button" variant="outline" onClick={()=>setDetailStaff(s)}>Lihat Detail <Eye size={16}/></Button></div></td></tr>)}</tbody></table></div>
      </section>
      <p className="kk-comparison-note">Pendapatan bersih simulasi belum mencakup seluruh biaya usaha. Total Komisi hanya closing FINAL contoh.</p>
    </>:tab==='riwayat'?<section className="kf-panel kf-paper kk-history">
      <div className="kk-history-head kf-panel-head"><div className="kf-panel-heading"><span className="ikon-bulat"><ClipboardCheck size={22} aria-hidden="true"/></span><div><h2>Riwayat Komisi Harian</h2><p>Contoh susunan Riwayat Closing per karyawan</p></div></div><PremiumSelect aria-label="Filter karyawan" value={filter} onChange={e=>{setFilter(e.target.value as StaffId|'semua');setHistoryDate(null);}}><option value="semua">Semua karyawan</option>{PREVIEW_STAFF.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</PremiumSelect></div>
      {rows.length===0?<p className="kk-empty">Belum ada catatan untuk periode contoh ini.</p>:<div className="kk-table-wrap"><table><caption className="sr-only">Catatan komisi harian simulasi</caption><thead><tr><th>Tanggal</th>{PREVIEW_STAFF.filter(s=>filter==='semua'||s.id===filter).map(s=><th key={s.id} scope="col" data-staff-column={s.id} aria-label={'Komisi '+s.id.toUpperCase()+' '+s.name} className="kk-num">{'Komisi '+s.id.toUpperCase()}<span>{s.name}</span></th>)}{filter==='semua'&&<th className="kk-num">Total Komisi</th>}<th>Status</th><th>Detail</th></tr></thead>
      <tbody>{[...rows].reverse().map(row=><HistoryRows key={row.date} row={row} filter={filter} onView={()=>setHistoryDate(row.date)}/>)}</tbody></table></div>}
    </section>:tab==='achievement'?<AchievementPanel/>:<SalaryPanel period={period} rows={rows} onView={setSalaryStaff}/>}
    {historyDate&&rows.find(r=>r.date===historyDate)&&<CommissionDialog row={rows.find(r=>r.date===historyDate)!} filter={filter} onClose={()=>setHistoryDate(null)}/>}
    {salaryStaff&&<SalaryDialog staff={salaryStaff} period={period} rows={rows} onClose={()=>setSalaryStaff(null)}/>}
    {detailStaff&&<StaffPerformanceDialog staff={detailStaff} rows={rows} periodLabel={config.label} open={true} onClose={()=>setDetailStaff(null)}/>}
  </section>;
}
const weekdayDate=(iso:string)=>new Date(iso+'T00:00:00+07:00').toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta',weekday:'long',day:'2-digit',month:'short',year:'numeric'});
function HistoryRows({row,filter,onView}:{row:PreviewRows[number];filter:StaffId|'semua';onView:()=>void}) {
  const people=PREVIEW_STAFF.filter(s=>filter==='semua'||s.id===filter);
  return <tr><td>{weekdayDate(row.date)}</td>{people.map(s=><td key={s.id} className="kk-num">{row.status==='FINAL'?rupiah(row[s.id].commission):'—'}</td>)}{filter==='semua'&&<td className="kk-num"><strong>{row.status==='FINAL'?rupiah(previewCommission(row)):'—'}</strong></td>}<td><span className="kk-tag" data-final={row.status==='FINAL'}>{row.status}</span></td><td><button type="button" className="kk-row-btn" onClick={onView}>Lihat</button></td></tr>;
}
function PreviewDialog({title,description,onClose,children}:{title:string;description:string;onClose:()=>void;children:React.ReactNode}){
  return <Dialog open onOpenChange={v=>{if(!v)onClose()}}><DialogContent className="kk-detail-dialog kk-review-dialog" hideCloseButton><header className="kk-detail-header"><div><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></div><DialogClose asChild><button type="button" className="kk-close" aria-label="Tutup">✕</button></DialogClose></header><div className="kk-detail-body">{children}</div><footer className="kk-detail-footer"><DialogClose asChild><Button variant="outline">Tutup</Button></DialogClose></footer></DialogContent></Dialog>;
}
function CommissionDialog({row,filter,onClose}:{row:PreviewRows[number];filter:StaffId|'semua';onClose:()=>void}){
  const people=PREVIEW_STAFF.filter(s=>filter==='semua'||s.id===filter);
  return <PreviewDialog title="Detail Komisi Harian" description={weekdayDate(row.date)+' · Data contoh'} onClose={onClose}>
    <span className="kk-tag" data-final={row.status==='FINAL'}>{row.status==='FINAL'?'FINAL':'MENUNGGU CLOSING'}</span>
    {people.map(s=><section className="kk-commission-person" key={s.id}><StaffIdentity staff={s}/><dl><div><dt>{s.id==='c'?'Pekerjaan':'Omzet'}</dt><dd>{s.id==='c'?angka(row[s.id].tasks):rupiah(row[s.id].revenue)}</dd></div>{s.id!=='c'&&<div><dt>Transaksi</dt><dd>{angka(row[s.id].transactions)}</dd></div>}<div><dt>Komisi FINAL</dt><dd>{row.status==='FINAL'?rupiah(row[s.id].commission):'Belum final'}</dd></div></dl></section>)}
    {filter==='semua'&&<div className="kk-slip-total"><span>Total Komisi</span><strong>{row.status==='FINAL'?rupiah(previewCommission(row)):'Belum final'}</strong></div>}
  </PreviewDialog>;
}
type AchievementItem=ReturnType<typeof previewHallOfFame>[number];
function recordPeriod(h:RecordHolder,item:AchievementItem){
  return item.group==='Bulanan'||item.id==='new-guests'?new Date(h.date+'T00:00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',month:'long',year:'numeric'}):h.date===h.endDate?labelDate(h.date):labelDate(h.date)+' – '+labelDate(h.endDate);
}
function LaurelFrame({children,empty=false}:{children:React.ReactNode;empty?:boolean}){
  return <span className="kk-laurel" data-empty={empty}><span className="kk-podium-frame">{children}</span><img src={laurelGold} className="kk-laurel-art" alt="" aria-hidden="true" draggable={false}/></span>;
}
function PodiumIdentity({entry,rank,onTeam}:{entry:RecordHolder|null;rank:number;onTeam:()=>void}){
  const staff=PREVIEW_STAFF.find(s=>s.id===entry?.id);
  if(!entry)return <><LaurelFrame empty><span className="kk-podium-vacant">{rank}</span></LaurelFrame><strong>Belum terisi</strong><small>Menunggu rekor</small></>;
  if(entry.id==='team'){
    const members=PREVIEW_STAFF.filter(s=>entry.members?.includes(s.id));
    return <><LaurelFrame><span className="kk-team-portraits" data-members={members.length} aria-label="Foto anggota tim contoh">{members.length?members.map(s=><span role="img" aria-label={'Foto ilustrasi '+s.name} title={s.name+' · '+s.employeeCode} key={s.id} className={'kk-portrait kk-portrait-'+s.id} style={{backgroundImage:`url(${teamPhoto})`}}/>):<Trophy size={24}/>}</span></LaurelFrame><strong>Tim Baturaden 25</strong><button type="button" className="kk-podium-roster" onClick={onTeam} aria-label={'Lihat anggota tim peringkat '+rank}>{members.length} anggota <Eye size={12}/></button></>;
  }
  return <><LaurelFrame>{staff&&<span role="img" aria-label={'Foto ilustrasi '+staff.name} className={'kk-portrait kk-portrait-'+staff.id} style={{backgroundImage:`url(${teamPhoto})`}}/>}</LaurelFrame><strong>{entry.name}</strong>{staff&&<><small>{staff.role}</small><span className="kk-podium-id">{staff.employeeCode}</span></>}</>;
}
function achievementIcon(item:AchievementItem){
  if(item.id.endsWith('-team'))return Users;
  switch(item.id){
    case 'revenue-individual':return TrendingUp;
    case 'weekly-individual':return CalendarDays;
    case 'monthly-individual':return CalendarCheck;
    case 'new-guests':return Users;
    case 'transactions':return ReceiptText;
    case 'cleaned':return Brush;
    case 'linen':return BedDouble;
    case 'extend':return Clock3;
    case 'booking':return CalendarCheck;
    default:return Trophy;
  }
}
function AchievementHeading({item}:{item:AchievementItem}){
  const Icon=achievementIcon(item);
  return <div className="kk-achievement-top"><span className="kk-achievement-icon"><Icon size={20} strokeWidth={2.2} aria-hidden="true"/></span><h3>{item.title}</h3></div>;
}
function AchievementPodium({item,onTeam}:{item:AchievementItem;onTeam:(entry:RecordHolder,rank:number)=>void}){
  return <div className="kk-podium" role="group" aria-label={'Podium '+item.title} data-count="3" style={{backgroundImage:`url(${stageGold})`}}>{[2,1,3].map(rank=>{const entry=item.ranking[rank-1]??null;return <div className="kk-podium-place" data-rank={rank} data-vacant={!entry} key={rank}><PodiumIdentity entry={entry} rank={rank} onTeam={()=>{if(entry)onTeam(entry,rank)}}/><div className="kk-podium-score">{entry?(item.money?rupiah(entry.value):angka(entry.value)):'—'}</div><small className="kk-podium-period">{entry?recordPeriod(entry,item):'—'}</small><span className="kk-podium-plinth" aria-label={'Peringkat '+rank}><img src={podiumGold} alt="" className="kk-podium-block-art" aria-hidden="true" draggable={false}/><span className="kk-podium-medal-ribbon" aria-hidden="true"/><span className="kk-podium-rank">{rank}</span></span></div>})}</div>;
}
function AchievementPanel(){
  const items=previewHallOfFame();
  const [teamDetail,setTeamDetail]=useState<{item:AchievementItem;entry:RecordHolder;rank:number}|null>(null);
  const groups=['Harian','Mingguan','Bulanan','Produktivitas dan Tamu'] as const;
  return <section className="ta-isi kk-achievement"><header className="kk-analytics-heading"><span className="ikon-bulat"><Trophy size={18}/></span><div><h3>Hall of Fame</h3><p className="kk-section-caption">Rekor sepanjang masa · Data contoh</p></div></header><p className="kk-section-caption">Tiga pencapaian terbaik sepanjang masa, termasuk beberapa rekor dari orang yang sama pada periode berbeda. Hari FINAL, minggu lengkap (Senin–Minggu), dan bulan selesai. Jika seri, pencapaian yang lebih awal tetap di atas.</p>{groups.map(group=><section className="kk-record-group" key={group}><h3 className="kk-record-group-title">• {(group==='Produktivitas dan Tamu'?group:'Rekor Omzet '+group).toUpperCase()}</h3><div className="kk-achievement-grid" data-group={group}>{items.filter(item=>item.group===group).map(item=><article key={item.id} className="kk-achievement-card"><AchievementHeading item={item}/><AchievementPodium item={item} onTeam={(entry,rank)=>setTeamDetail({item,entry,rank})}/></article>)}</div></section>)}{teamDetail&&<PreviewDialog title="Anggota Tim Pencapaian" description={'Peringkat '+teamDetail.rank+' · '+recordPeriod(teamDetail.entry,teamDetail.item)+' · Data contoh'} onClose={()=>setTeamDetail(null)}><div className="kk-slip-total"><span>{teamDetail.item.title}</span><strong>{rupiah(teamDetail.entry.value)}</strong></div>{PREVIEW_STAFF.filter(s=>teamDetail.entry.members?.includes(s.id)).map(s=><div className="kk-roster-person" key={s.id}><StaffIdentity staff={s}/></div>)}<p className="kk-detail-footnote">Anggota berdasarkan aktivitas pada fixture periode rekor, bukan absensi atau foto karyawan asli.</p></PreviewDialog>}</section>;
}
function SalaryPanel({period,rows,onView}:{period:PreviewPeriod;rows:PreviewRows;onView:(s:Staff)=>void}){
  const issue=previewSalary(period,rows,'a');
  return <section className="ta-isi kk-salary"><header className="kk-analytics-heading"><span className="ikon-bulat"><Banknote size={18}/></span><h3>Rekap Pendapatan Bulanan</h3></header><div className="kk-issue-banner"><div><b>{issue.issued?'Slip terbit (simulasi)':'Jadwal penerbitan slip'}</b><p>{weekdayDate(issue.issuance)} · 00.00 WIB</p></div><span className="kk-tag" data-final={issue.issued}>{issue.issued?'TERBIT CONTOH':rows.length?'DRAF':'BELUM ADA DATA'}</span></div><p className="kk-section-caption">Rekap komisi FINAL dan pembayaran contoh, bukan instruksi membayar ulang. Belum ada penerbitan otomatis nyata.</p><div className="kk-salary-grid">{PREVIEW_STAFF.map(s=>{const slip=previewSalary(period,rows,s.id);return <article className="kk-salary-card" key={s.id}><StaffIdentity staff={s}/><div className="kk-slip-total"><span>Penghasilan bersih contoh</span><strong>{rupiah(slip.net)}</strong></div><dl><div><dt>Sudah dibayar (contoh)</dt><dd>{rupiah(slip.paid)}</dd></div><div><dt>Sisa (contoh)</dt><dd>{rupiah(slip.remaining)}</dd></div></dl><Button variant="outline" onClick={()=>onView(s)}><FileText size={16}/>Lihat Slip PDF</Button></article>})}</div></section>;
}
function SalaryDialog({staff,period,rows,onClose}:{staff:Staff;period:PreviewPeriod;rows:PreviewRows;onClose:()=>void}){
  const [url,setUrl]=useState<string|null>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let active=true,objectUrl:string|undefined;
    createSalaryPreviewPdf(period,rows,staff.id).then(bytes=>{
      if(!active)return;
      objectUrl=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/pdf'}));setUrl(objectUrl);
    }).catch(()=>{if(active)setError(true)});
    return ()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[period,rows,staff.id]);
  return <PreviewDialog title="Slip Pendapatan Karyawan" description={PREVIEW_PERIODS.find(p=>p.id===period)!.label+' · PDF A5 · Simulasi'} onClose={onClose}>
    {error?<p role="alert">PDF belum dapat dibuat. Tutup dan buka kembali slip untuk mencoba lagi.</p>:url?<><iframe className="kk-salary-pdf" title="PDF slip pendapatan" src={url}/><div className="kk-pdf-actions"><a className="kk-row-btn" href={url} target="_blank" rel="noopener noreferrer"><Eye size={16}/>Buka PDF</a><a className="kk-row-btn" href={url} download={'Slip-Simulasi-'+staff.employeeCode+'-'+period+'.pdf'}><Download size={16}/>Unduh PDF</a></div></>:<p role="status">Menyiapkan PDF slip pendapatan…</p>}
    <p className="kk-detail-footnote">Dokumen ini hanya simulasi desain, bukan slip resmi atau bukti pembayaran.</p>
  </PreviewDialog>;
}
