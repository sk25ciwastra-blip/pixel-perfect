import { useState } from 'react';
import { BarChart3, CalendarDays, ClipboardCheck, Coins, Info, ReceiptText, TrendingUp, Eye, Wallet, Users, BedDouble, CalendarCheck, NotebookPen, Brush } from 'lucide-react';
import { PremiumSelect } from '@/components/premium-select';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog';
import { posisiSkala } from '@/lib/skala-grafik';
import teamPhoto from '@/assets/header-kinerja-karyawan.jpg';
import { PREVIEW_PERIODS, PREVIEW_STAFF, previewDays, previewTotals, previewCommission, previewActivity, type PreviewPeriod, type StaffId } from '@/lib/kinerja-karyawan-preview';
// Reuse the same finance presentation layer, not finance data or handlers.
import '@/components/keuangan.css';
import '@/components/keuangan-tim-akses.css';
import '@/components/keuangan-ringkasan-grafik.css';
import '@/components/kinerja-karyawan-preview.css';

const rupiah = (n:number) => 'Rp '+n.toLocaleString('id-ID');
const angka = (n:number) => n.toLocaleString('id-ID');
const labelDate = (iso:string) => new Date(iso+'T00:00:00+07:00').toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric'});
type BarItem = { name:string; value:number; color:string };
// Dashboard-style vertical chart: grid, scaled rupiah axis and labelled columns.
function BarChart({title,items}:{title:string;items:BarItem[]}) {
  const max=Math.max(1_000_000,...items.map(i=>i.value));
  const unit=10**Math.floor(Math.log10(max/4));
  const step=[1,2,5,10].map(v=>v*unit).find(v=>v>=max/4)??unit*10;
  const ticks=Array.from({length:5},(_,i)=>i*step);
  return <section className="kf-overview-chart-card kk-chart" aria-label={title}>
    <div className="kf-overview-chart-header"><span className="kf-overview-chart-icon"><BarChart3 size={19} aria-hidden="true"/></span><div><h3>{title}</h3></div></div>
    <div className="kk-dashboard-chart" role="img" aria-label={items.map(i=>i.name+': '+rupiah(i.value)).join(', ')}>
      <div className="kk-chart-axis">{[...ticks].reverse().map(t=><span key={t}>{t===0?'0':(t/1e6).toLocaleString('id-ID')+' jt'}</span>)}</div>
      <div className="kk-chart-plot">
        <div className="kk-chart-bars">
          {ticks.map((t,i)=><i key={t} style={{bottom:i*25+'%'}} aria-hidden="true"/>)}
          {items.map(i=><div className="kk-chart-column" key={i.name} title={i.name+': '+rupiah(i.value)}><div className="kk-chart-bar" style={{height:posisiSkala(i.value,ticks)*100+'%',background:`linear-gradient(to top,${i.color},color-mix(in srgb,${i.color} 50%,white))`}}/></div>)}
        </div>
        <div className="kk-chart-labels">{items.map(i=><div key={i.name}><span>{i.name}</span><strong>{rupiah(i.value)}</strong></div>)}</div>
      </div>
    </div>
  </section>;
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
  const shown=filter==='semua'?totals:totals.filter(s=>s.id===filter);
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
    <div className="kk-kpis">
      <div><span><TrendingUp size={16}/> Omzet tim</span><strong>{rupiah(teamRevenue)}</strong><small>Akumulasi periode</small></div>
      <div><span><ReceiptText size={16}/> Transaksi tim</span><strong>{angka(totals.reduce((n,s)=>n+s.transactions,0))}</strong><small>Transaksi contoh</small></div>
      <div><span><Coins size={16}/> Komisi final</span><strong>{rupiah(teamCommission)}</strong><small>Hanya contoh closing FINAL</small></div>
      <div><span><ClipboardCheck size={16}/> Pekerjaan HK</span><strong>{angka(totals.reduce((n,s)=>n+s.tasks,0))}</strong><small>Pekerjaan selesai</small></div>
    </div>

    {tab==='ringkasan'?<>
      <div className="kk-charts">
        <BarChart title="Perbandingan omzet saat bertugas" items={totals.filter(s=>s.id!=='c').map(s=>({name:s.name,value:s.revenue,color:s.color}))}/>
        <BarChart title="Perbandingan komisi bulanan" items={totals.map(s=>({name:s.name,value:s.commission,color:s.color}))}/>
      </div>
      <div className="kk-staff">
        {shown.map(s=>{const recent=last?.[s.id];return <article className="kf-panel kf-paper kk-card" key={s.id}>
          <StaffIdentity staff={s}/>
          <div className="kk-metrics">{s.id==='c'?<div><span>Total pekerjaan selesai</span><strong>{angka(s.tasks)}</strong><small>+{angka(recent?.tasks??0)} pada tanggal pilihan</small></div>:<>
            <div><span>Omzet saat bekerja</span><strong>{rupiah(s.revenue)}</strong><small>+{rupiah(recent?.revenue??0)} pada tanggal pilihan</small></div>
            <div><span>Jumlah transaksi</span><strong>{angka(s.transactions)}</strong><small>+{angka(recent?.transactions??0)} pada tanggal pilihan</small></div></>}
          </div>
          <div className="kk-commission"><span>Total komisi FINAL</span><strong>{rupiah(s.commission)}</strong><small>{last?.status==='BERJALAN'?'Komisi tanggal pilihan menunggu contoh closing.':'Akumulasi closing FINAL contoh'}</small></div>
          <Button type="button" variant="outline" className="kk-detail-btn" onClick={()=>setDetailStaff(s)}>Lihat Detail <Eye size={16}/></Button>
        </article>;})}
      </div>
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
