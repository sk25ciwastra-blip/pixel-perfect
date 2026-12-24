import { useState } from 'react';
import { BarChart3, CalendarDays, ClipboardCheck, Coins, Info, ReceiptText, TrendingUp, Eye, Wallet, Users, BedDouble, CalendarCheck, NotebookPen, Brush } from 'lucide-react';
import { PremiumSelect } from '@/components/premium-select';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog';
import teamPhoto from '@/assets/header-kinerja-karyawan.jpg';
import { PREVIEW_PERIODS, PREVIEW_STAFF, previewDays, previewTotals, previewCommission, previewActivity, type PreviewPeriod, type StaffId } from '@/lib/kinerja-karyawan-preview';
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
  const max=Math.max(1000000,...rows.flatMap(r=>[r.a.revenue,r.b.revenue]));
  const upper=Math.ceil(max/1000000)*1000000;
  const x=(i:number)=>44+Math.max(0,i)*304/Math.max(1,rows.length-1);
  const y=(n:number)=>128-n/upper*112;
  const record=rows[index];
  return <ChartPanel title="Tren omzet harian" icon={TrendingUp}>
    {rows.length?<><svg className="kk-trend-svg" viewBox="0 0 360 150" aria-label="Grafik omzet harian receptionist">
      {[0,1,2,3,4].map(i=>{const n=upper*i/4;return <g key={i}><line x1="44" x2="350" y1={y(n)} y2={y(n)} className="kk-grid-line"/><text x="38" y={y(n)+3} textAnchor="end">{n===0?'0':(n/1e6).toLocaleString('id-ID')+' jt'}</text></g>})}
      {receptionists.map(s=><polyline key={s.id} points={rows.map((r,i)=>x(i)+','+y(r[s.id].revenue)).join(' ')} stroke={s.color} strokeWidth="2.5" fill="none" strokeLinejoin="round"/>)}
      {record&&<line x1={x(index)} x2={x(index)} y1="16" y2="128" stroke="#a99b7f" strokeDasharray="3 3"/>}
      {rows.map((r,i)=><g key={r.date} tabIndex={0} role="button" aria-label={labelDate(r.date)+': '+receptionists.map(s=>s.name+' '+rupiah(r[s.id].revenue)).join(', ')} onMouseEnter={()=>setSelected(i)} onFocus={()=>setSelected(i)} onClick={()=>setSelected(i)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(i)}}}>
        <rect x={x(i)-Math.min(10,152/Math.max(1,rows.length-1))} y="12" width={Math.min(20,304/Math.max(1,rows.length-1))} height="120" fill="transparent"/>
        {receptionists.map(s=><circle key={s.id} cx={x(i)} cy={y(r[s.id].revenue)} r={i===index?4:2} fill={s.color} pointerEvents="none"/>)}
        <title>{labelDate(r.date)} · {receptionists.map(s=>s.name+': '+rupiah(r[s.id].revenue)).join(' · ')}</title>
      </g>)}
      {[...new Set([0,Math.floor((rows.length-1)/2),rows.length-1])].map(i=><text key={i} x={x(i)} y="146" textAnchor={i===0?'start':i===rows.length-1?'end':'middle'}>{rows[i]!.date.slice(-2)} </text>)}
    </svg><div className="kk-trend-detail" aria-live="polite"><span>{record?labelDate(record.date):'—'}</span>{receptionists.map(s=><span key={s.id}><i style={{background:s.color}}/>{s.name.replace('Receptionist ','Rec. ')} <strong>{rupiah(record?.[s.id].revenue??0)}</strong></span>)}</div></>:<p className="kk-chart-empty">Belum ada omzet pada periode ini.</p>}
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
function ProductivityChart({rows}:{rows:PreviewRows}){
  const a=previewActivity(rows,'a'),b=previewActivity(rows,'b');
  const groups=[{name:'Check-in',values:[a.walkIns,b.walkIns]},{name:'Booking',values:[a.bookings,b.bookings]},{name:'Overtime',values:[a.overtime,b.overtime]},{name:'Extend',values:[a.extend,b.extend]}];
  const max=Math.max(4,...groups.flatMap(g=>g.values)),step=Math.max(1,Math.ceil(max/4/10)*10),upper=step*4;
  return <ChartPanel title="Produktivitas Receptionist" icon={BarChart3}><div className="kk-product-chart"><div className="kk-product-axis">{[4,3,2,1,0].map(n=><span key={n}>{n*step}</span>)}</div><div className="kk-product-plot"><div className="kk-product-bars">{[0,1,2,3,4].map(i=><i key={i} style={{bottom:i*25+'%'}}/>)}{groups.map(g=><div className="kk-product-group" key={g.name}>{g.values.map((n,i)=><div className="kk-product-column" key={i} title={receptionists[i]!.name+' · '+g.name+': '+n}><span style={{height:n/upper*100+'%',background:receptionists[i]!.color}}/>{n>0&&<small style={{bottom:n/upper*100+'%'}}>{n}</small>}</div>)}</div>)}</div><div className="kk-product-labels">{groups.map(g=><span key={g.name}>{g.name}</span>)}</div></div></div><div className="kk-chart-key">{receptionists.map(s=><span key={s.id}><i style={{background:s.color}}/>{s.name}</span>)}</div></ChartPanel>;
}
function HkChart({rows}:{rows:PreviewRows}){
  const m=previewActivity(rows,'c');
  const items=[['Bersihkan kamar',m.cleaned,'#31896e'],['Penggantian linen',m.linen,'#3979b6'],['Pemeriksaan kamar',m.roomChecks,'#b58a36'],['Laporan perawatan',m.maintenanceReports,'#8666af']] as const;
  const max=Math.max(1,...items.map(i=>i[1]));
  return <ChartPanel title="Aktivitas Housekeeping" icon={Brush}><div className="kk-hk-chart">{items.map(([label,n,color])=><div key={label}><span>{label}</span><div className="kk-hk-track" title={label+': '+n}><span style={{width:n/max*100+'%',background:color}}/></div><strong>{angka(n)}</strong></div>)}</div></ChartPanel>;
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
        {hk?<MetricPanel icon={Brush} title="Rincian pekerjaan HK" items={ [['Kamar selesai dibersihkan',m.cleaned],['Penggantian linen',m.linen],['Pemeriksaan kamar',m.roomChecks],['Laporan perawatan',m.maintenanceReports]] }/>:<>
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
  const [tab,setTab]=useState<'ringkasan'|'riwayat'>('ringkasan');
  const [filter,setFilter]=useState<StaffId|'semua'>('semua');
  const [expanded,setExpanded]=useState<string|null>(null);
  const [detailStaff,setDetailStaff]=useState<Staff|null>(null);
  const config=PREVIEW_PERIODS.find(p=>p.id===period)!;
  const rows=previewDays(period,day);
  const totals=PREVIEW_STAFF.map(staff=>({...staff,...previewTotals(rows,staff.id)}));
  const teamRevenue=totals.reduce((sum,m)=>sum+m.revenue,0);
  const teamCommission=totals.reduce((sum,m)=>sum+m.commission,0);
  const last=rows.at(-1);
  function selectPeriod(value:string) {
    const next=PREVIEW_PERIODS.find(p=>p.id===value);
    if(!next)return;
    setPeriod(next.id);setDay(next.days);setFilter('semua');setExpanded(null);setDetailStaff(null);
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
    </nav>
    <div className="kk-note" role="note"><span className="kk-preview-label"><Info size={14} aria-hidden="true"/> DATA CONTOH</span><p>Pratinjau desain. Angka, tanggal dan nama di bawah adalah simulasi; bukan transaksi, absensi atau komisi sebenarnya.</p></div>
    <div className="kf-overview-period kk-controls">
      <label><CalendarDays size={16}/> Periode
        <PremiumSelect aria-label="Periode contoh" value={period} onChange={e=>selectPeriod(e.target.value)}>
          {PREVIEW_PERIODS.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}
        </PremiumSelect>
      </label>
      <label>Simulasi sampai tanggal
        <PremiumSelect aria-label="Tanggal simulasi" value={String(day)} disabled={config.days===0} onChange={e=>{setDay(Number(e.target.value));setExpanded(null);}}>
          {config.days===0?<option value="0">Belum ada data</option>:Array.from({length:config.days},(_,idx)=><option key={idx+1} value={String(idx+1)}>{labelDate(period+'-'+String(idx+1).padStart(2,'0'))}</option>)}
        </PremiumSelect>
      </label>
      <div className="kk-status"><span className="kk-tag" data-final={config.status==='FINAL'&&day===config.days}>{config.status==='FINAL'&&day<config.days?'SIMULASI BERJALAN':config.status}</span><span>{last?'Sampai '+labelDate(last.date):'Awal periode baru'}</span></div>
    </div>
    <div className="ta-ringkasan kk-kpis">
      <section className="ta-kpi"><TrendingUp/><div><p>Omzet tim</p><strong>{rupiah(teamRevenue)}</strong><small>{comparison(teamRevenue,previousTotal?.reduce((n,s)=>n+s.revenue,0),rupiah)}</small></div></section>
      <section className="ta-kpi"><ReceiptText/><div><p>Transaksi tim</p><strong>{angka(totals.reduce((n,s)=>n+s.transactions,0))}</strong><small>{comparison(totals.reduce((n,s)=>n+s.transactions,0),previousTotal?.reduce((n,s)=>n+s.transactions,0),angka)}</small></div></section>
      <section className="ta-kpi"><Coins/><div><p>Komisi final</p><strong>{rupiah(teamCommission)}</strong><small>{comparison(teamCommission,previousFinal?.reduce((n,r)=>n+previewCommission(r),0),rupiah)}</small></div></section>
      <section className="ta-kpi"><ClipboardCheck/><div><p>Pekerjaan HK</p><strong>{angka(totals.reduce((n,s)=>n+s.tasks,0))}</strong><small>{comparison(totals.reduce((n,s)=>n+s.tasks,0),previousTotal?.reduce((n,s)=>n+s.tasks,0),angka)}</small></div></section>
    </div>
    {previous&&<p className="kk-comparison-note">Pembanding: {previousPeriod?.label} sampai tanggal {rows.length}; komisi membandingkan {currentFinalDays} hari FINAL.</p>}
    {tab==='ringkasan'?<>
      <div className="kk-analytics-grid">
        <RevenueTrend key={period+'-'+day} rows={rows}/>
        <PaymentChart rows={rows}/>
        <ProductivityChart rows={rows}/>
        <HkChart rows={rows}/>
      </div>
      <section className="ta-isi kk-summary-table">
        <header className="kk-analytics-heading"><span className="ikon-bulat"><Users size={18}/></span><h3>Ringkasan Kinerja Tim</h3></header>
        <div className="ta-table-scroll"><table className="ta-table" aria-label="Ringkasan kinerja per karyawan"><thead><tr><th>Karyawan</th><th>Omzet</th><th>Transaksi</th><th>Pekerjaan HK</th><th>Komisi FINAL</th><th>Detail</th></tr></thead><tbody>{totals.map(s=><tr key={s.id} className="kk-card"><td data-label="Karyawan"><StaffIdentity staff={s}/></td><td data-label="Omzet">{s.id==='c'?'—':rupiah(s.revenue)}</td><td data-label="Transaksi">{s.id==='c'?'—':angka(s.transactions)}</td><td data-label="Pekerjaan HK">{s.id==='c'?angka(s.tasks):'—'}</td><td data-label="Komisi FINAL"><strong>{rupiah(s.commission)}</strong></td><td data-label="Detail"><div className="ta-actions"><Button type="button" variant="outline" onClick={()=>setDetailStaff(s)}>Lihat Detail <Eye size={16}/></Button></div></td></tr>)}</tbody></table></div>
      </section>
    </>:<section className="kf-panel kf-paper kk-history">
      <div className="kk-history-head kf-panel-head"><div className="kf-panel-heading"><span className="ikon-bulat"><ClipboardCheck size={22} aria-hidden="true"/></span><div><h2>Riwayat Komisi Harian</h2><p>Contoh susunan Riwayat Closing per karyawan</p></div></div><PremiumSelect aria-label="Filter karyawan" value={filter} onChange={e=>{setFilter(e.target.value as StaffId|'semua');setExpanded(null);}}><option value="semua">Semua karyawan</option>{PREVIEW_STAFF.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</PremiumSelect></div>
      {rows.length===0?<p className="kk-empty">Belum ada catatan untuk periode contoh ini.</p>:<div className="kk-table-wrap"><table><caption className="sr-only">Catatan komisi harian simulasi</caption><thead><tr><th>Tanggal</th>{PREVIEW_STAFF.filter(s=>filter==='semua'||s.id===filter).map(s=><th key={s.id} scope="col" data-staff-column={s.id} aria-label={'Komisi '+s.id.toUpperCase()+' '+s.name} className="kk-num">{'Komisi '+s.id.toUpperCase()}<span>{s.name}</span></th>)}{filter==='semua'&&<th className="kk-num">Total Komisi</th>}<th>Status</th><th>Detail</th></tr></thead>
      <tbody>{[...rows].reverse().map(row=><HistoryRows key={row.date} row={row} filter={filter} expanded={expanded===row.date} toggle={()=>setExpanded(expanded===row.date?null:row.date)}/>)}</tbody></table></div>}
    </section>}
    {detailStaff&&<StaffPerformanceDialog staff={detailStaff} rows={rows} periodLabel={config.label} open={true} onClose={()=>setDetailStaff(null)}/>}
  </section>;
}
function HistoryRows({row,filter,expanded,toggle}:{row:ReturnType<typeof previewDays>[number];filter:StaffId|'semua';expanded:boolean;toggle:()=>void}) {
  const people=PREVIEW_STAFF.filter(s=>filter==='semua'||s.id===filter);
  return <><tr><td>{labelDate(row.date)}</td>{people.map(s=><td key={s.id} className="kk-num">{row.status==='FINAL'?rupiah(row[s.id].commission):'—'}</td>)}{filter==='semua'&&<td className="kk-num"><strong>{row.status==='FINAL'?rupiah(previewCommission(row)):'—'}</strong></td>}<td><span className="kk-tag" data-final={row.status==='FINAL'}>{row.status}</span></td><td><button type="button" className="kk-row-btn" aria-expanded={expanded} onClick={toggle}>{expanded?'Tutup':'Lihat'}</button></td></tr>
  {expanded&&<tr className="kk-expanded"><td colSpan={people.length+(filter==='semua'?4:3)}><div>{people.map(s=><section key={s.id}><strong>{s.name}</strong>{s.id==='c'?<span>{angka(row[s.id].tasks)} pekerjaan selesai</span>:<><span>{rupiah(row[s.id].revenue)} omzet</span><span>{angka(row[s.id].transactions)} transaksi</span></>}</section>)}</div></td></tr>}</>;
}
