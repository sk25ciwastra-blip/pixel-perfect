import { PremiumSelect } from '@/components/premium-select';
import { createFileRoute } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { usePeran } from '@/lib/peran';
import { usePremiumConfirmation } from '@/components/premium-confirmation';
import { ActionResultDialog, type ActionResultState } from '@/components/action-result-dialog';
import { setEmployeeAccountStatus,resendEmployeeStatusNotice } from '@/lib/employee.functions';
import { Plus, Users, CircleCheck, GraduationCap, CirclePause, List, ShieldCheck, History, Search, Eye, Pencil, UserRound, Brush, Crown } from 'lucide-react';
import { Kerangka } from '@/components/kerangka';
import { TombolHapusDemo } from '@/components/hapus-data-demo';
import { Button } from '@/components/ui/button';
import { useTable, type Employee } from '@/lib/data-live';
import { EmployeeAvatar } from '@/components/employee-avatar';
import { FormKaryawan } from '@/components/form-karyawan';
import { DetailKaryawan } from '@/components/detail-karyawan';
import { meta } from '@/lib/meta';
import '@/components/tim-akses.css';
type Posisi='receptionist'|'housekeeping'|'supervisor'|'inspector'|'investor';
const daftarPosisi:Posisi[]=['receptionist','housekeeping','supervisor','inspector','investor'];
const labelPosisi:Record<Posisi,string>={receptionist:'Receptionist',housekeeping:'Housekeeping',supervisor:'Supervisor',inspector:'Inspector',investor:'Investor'};
export const Route=createFileRoute('/karyawan')({validateSearch:(s:Record<string,unknown>):{bagian?:Posisi|undefined}=>({bagian:daftarPosisi.includes(s['bagian'] as Posisi)?s['bagian'] as Posisi:undefined}),head:()=>meta('Tim & Akses','Daftar tim dan akses per posisi Baturaden 25 Homestay.'),component:Halaman});
function Halaman(){const {bagian}=Route.useSearch();const {peran}=usePeran();const confirm=usePremiumConfirmation();const changeStatus=useServerFn(setEmployeeAccountStatus);const resend=useServerFn(resendEmployeeStatusNotice);const events=useTable('employee_account_status_events',peran==='owner',undefined,false,true);const [result,setResult]=useState<ActionResultState|null>(null);const [busyStatus,setBusyStatus]=useState(false);const inFlight=useRef(false);const semua=useTable('employees');const [tab,setTab]=useState<'daftar'|'akses'|'riwayat'>('daftar');const logKaryawan=useTable('activity_logs',tab==='riwayat');const {refresh,error}=semua;const rows=semua.rows.filter(k=>!k.deleted_at&&(!bagian||k.position===bagian));const [item,setItem]=useState<Employee|null>(null);const [open,setOpen]=useState(false);
 const [detail,setDetail]=useState<Employee|null>(null);const [cari,setCari]=useState('');const [status,setStatus]=useState('semua');const [posisi,setPosisi]=useState('semua');const [urutan,setUrutan]=useState('terbaru');
 const hasil=rows.filter(k=>`${k.name} ${k.employee_id} ${labelPosisi[k.position]}`.toLocaleLowerCase('id-ID').includes(cari.toLocaleLowerCase('id-ID'))&&(status==='semua'||k.active===(status==='aktif'))&&(posisi==='semua'||k.position===posisi)).sort((a,b)=>urutan==='nama'?a.name.localeCompare(b.name,'id'):urutan==='terlama'?a.created_at.localeCompare(b.created_at):b.created_at.localeCompare(a.created_at));
 const tanggal=(iso:string)=>new Date(iso).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric'});
 const emailMessage=(s:string)=>s==='accepted'?'Email pemberitahuan diterima oleh layanan pengiriman.':s==='disabled'?'Email belum diaktifkan.':s==='not_sent'?'Email belum terkirim.':'Email belum dapat dipastikan terkirim.';
 const latestEvent=(k:Employee)=>events.rows.filter(x=>x.employee_id===k.id&&x.active===k.active&&x.user_id===k.user_id).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))||String(b.id).localeCompare(String(a.id)))[0];
 async function toggleAccount(k:Employee){if(peran!=='owner'||inFlight.current)return;inFlight.current=true;setBusyStatus(true);try{const next=!k.active;const yes=await confirm({title:next?'Aktifkan Akun?':'Nonaktifkan Akun?',description:`${k.name} (${k.employee_id})\n${next?'Akses akan dipulihkan sesuai jabatan.':'Akses aplikasi akan dihentikan. Riwayat transaksi dan data karyawan tetap tersimpan.'}\nPemberitahuan email akan diproses setelah perubahan status.`,confirmLabel:next?'Aktifkan':'Nonaktifkan',cancelLabel:'Batal',danger:!next});if(yes===null)return;const response=await changeStatus({data:{id:k.id,expectedActive:k.active,active:next}});if(response.active!==next)throw new Error('Status belum dapat dipastikan.');await refresh({throwOnError:true});void events.refresh();setDetail(null);setResult({kind:'success',title:next?'Akun Diaktifkan':'Akun Dinonaktifkan',description:emailMessage(response.emailStatus)});}catch(e){void refresh();setResult({kind:'error',title:'Perubahan Status Belum Terverifikasi',description:e instanceof Error?e.message:'Periksa status sebelum mencoba lagi.'});}finally{inFlight.current=false;setBusyStatus(false);}}
 async function retryNotice(k:Employee){if(peran!=='owner'||inFlight.current)return;inFlight.current=true;setBusyStatus(true);try{if(await confirm({title:'Kirim Ulang Pemberitahuan?',description:`Pemberitahuan status terakhir untuk ${k.name}.`,confirmLabel:'Kirim Ulang',cancelLabel:'Batal'})===null)return;const r=await resend({data:{id:k.id}});void events.refresh();setResult({kind:r.emailStatus==='accepted'?'success':'error',title:'Pemberitahuan Akun',description:emailMessage(r.emailStatus)});}catch(e){setResult({kind:'error',title:'Pemberitahuan Belum Terkirim',description:e instanceof Error?e.message:'Periksa kembali.'});}finally{inFlight.current=false;setBusyStatus(false);}}
 function edit(k?:Employee){setItem(k??null);setOpen(true)}
 return <Kerangka judul={bagian?`Tim & Akses · ${labelPosisi[bagian]}`:'Tim & Akses'} keterangan="Kelola data karyawan, peran, dan hak akses operasional.">
 {error&&<p role="alert">{error}</p>}{peran==='owner'&&events.error&&<p role="status" className="text-sm">Perubahan status akun belum tersedia. Hubungi Owner untuk aktivasi backend.</p>}
 <div className="ta-halaman">
 <div className="ta-ringkasan">
 <section className="ta-kpi"><Users/><div><p>Total Karyawan</p><strong>{semua.loading?'—':rows.length}<span>Orang</span></strong></div></section>
 <section className="ta-kpi" data-ton="hijau"><CircleCheck/><div><p>Akun Aktif</p><strong>{semua.loading?'—':rows.filter(k=>k.active).length}<span>Orang</span></strong></div></section>
 <section className="ta-kpi"><GraduationCap/><div><p>Pelatihan</p><strong title="Status pelatihan seluruh tim belum tersedia pada daftar ini">—</strong></div></section>
 <section className="ta-kpi" data-ton="merah"><CirclePause/><div><p>Nonaktif</p><strong>{semua.loading?'—':rows.filter(k=>!k.active).length}<span>Orang</span></strong></div></section>
 </div>
 <section className="ta-isi">
 <div className="ta-toolbar"><div className="ta-tabs" role="tablist" aria-label="Tim dan akses">
 <Button role="tab" aria-selected={tab==='daftar'} variant={tab==='daftar'?'default':'outline'} onClick={()=>setTab('daftar')}><List/>Daftar Karyawan</Button>
 <Button role="tab" aria-selected={tab==='akses'} variant={tab==='akses'?'default':'outline'} onClick={()=>setTab('akses')}><ShieldCheck/>Hak Akses</Button>
 <Button role="tab" aria-selected={tab==='riwayat'} variant={tab==='riwayat'?'default':'outline'} onClick={()=>setTab('riwayat')}><History/>Riwayat Perubahan</Button>
 </div>{tab==='daftar'&&<Button className="ta-ajouter" onClick={()=>edit()}><Plus/>Tambah Karyawan</Button>}</div>
 {tab==='daftar'&&<><div className="ta-filtres"><label className="ta-recherche"><Search/><input aria-label="Cari karyawan" placeholder="Cari nama, ID karyawan, atau jabatan..." value={cari} onChange={e=>setCari(e.target.value)}/></label><PremiumSelect aria-label="Status karyawan" value={status} onChange={e=>setStatus(e.target.value)}><option value="semua">Semua Status</option><option value="aktif">Aktif</option><option value="nonaktif">Nonaktif</option></PremiumSelect><PremiumSelect aria-label="Peran karyawan" value={posisi} onChange={e=>setPosisi(e.target.value)}><option value="semua">Semua Peran</option>{daftarPosisi.map(p=><option key={p} value={p}>{labelPosisi[p]}</option>)}</PremiumSelect><PremiumSelect aria-label="Urutan karyawan" value={urutan} onChange={e=>setUrutan(e.target.value)}><option value="terbaru">Terbaru</option><option value="terlama">Terlama</option><option value="nama">Nama A–Z</option></PremiumSelect></div>
 <div className="ta-table-scroll"><table className="ta-table"><thead><tr>{['No.','ID Karyawan','Nama Karyawan','Peran / Jabatan','Status','Tanggal Bergabung','Aksi'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{hasil.map((k,i)=><tr key={k.id}><td>{i+1}</td><td><span className="ta-id">{k.employee_id}</span></td><td><span className="ta-nom"><EmployeeAvatar employeeId={k.id} name={k.name} className="ta-avatar" />{k.name}</span></td><td><span className="ta-role">{k.position==='housekeeping'?<Brush/>:k.position==='supervisor'?<Crown/>:<UserRound/>}{labelPosisi[k.position]}</span></td><td><div className="ta-status-controls"><span className="ta-status" data-actif={k.active}><i/>{k.active?'Aktif':'Nonaktif'}</span>{peran==='owner'&&<><button type="button" className="ta-status-switch" role="switch" aria-checked={k.active} aria-label={`Status akun ${k.name}`} disabled={busyStatus||!k.user_id||Boolean(events.error)||events.loading} onClick={()=>void toggleAccount(k)} title={events.error?'Backend perubahan status belum tersedia':undefined}><span/></button>{latestEvent(k)&&latestEvent(k)?.email_status!=='accepted'&&<button type="button" className="ta-status-retry" disabled={busyStatus} onClick={()=>void retryNotice(k)}>Kirim ulang email</button>}</>}</div></td><td>{tanggal(k.created_at)}</td><td><div className="ta-actions"><Button variant="outline" size="sm" onClick={()=>setDetail(k)}><Eye/>Detail</Button><Button variant="outline" size="sm" onClick={()=>edit(k)}><Pencil/>Ubah</Button><TombolHapusDemo kind="employee" id={k.id} code={k.employee_id} name={k.name} onDeleted={()=>{setDetail(current=>current?.id===k.id?null:current);void refresh()}} /></div></td></tr>)}</tbody></table></div>
 {semua.loading&&<p className="ta-vide">Memuat anggota tim…</p>}{!semua.loading&&!hasil.length&&<p className="ta-vide">Tidak ada anggota tim yang sesuai.</p>}</>}
 {tab==='akses'&&<div className="ta-table-scroll">
  <p className="p-4 text-sm text-muted-foreground">Ringkasan akses halaman sesuai jabatan. Hak menyimpan pembayaran, sesi kas, dan perubahan data tetap divalidasi di server. Pengaturan bisnis hanya Owner.</p>
  <table className="ta-table"><thead><tr><th>Jabatan</th><th>Halaman yang dapat dibuka</th><th>Pengaturan</th></tr></thead>
  <tbody>{([
    ['Receptionist','Dashboard, Kamar, Booking, Check-in, Transaksi, Tamu, Keuangan, Laporan'],
    ['Supervisor','Dashboard, Kamar, Booking, Check-in, Transaksi, Tamu, Housekeeping, Keuangan, Laporan'],
    ['Housekeeping','Dashboard, Kamar, Housekeeping'],
    ['Inspector','Dashboard, Kamar, Booking, Transaksi, Tamu, Housekeeping'],
    ['Investor','Dashboard, Kamar'],
  ] as const).map(([role,pages])=><tr key={role}><td><strong>{role}</strong></td><td>{pages}</td><td>Akun &amp; Keamanan pribadi</td></tr>)}</tbody></table>
  <p className="p-4 text-xs text-muted-foreground">Tidak ada tombol ubah permission langsung di sini; perubahan jabatan dan izin backend memerlukan alur resmi Owner.</p>
 </div>}
 {tab==='riwayat'&&<div className="ta-table-scroll">
  <p className="p-4 text-sm text-muted-foreground">Riwayat aktivitas karyawan yang telah tercatat oleh sistem. Data lama yang tidak pernah diaudit tidak direkonstruksi.</p>
  {logKaryawan.error&&<p role="alert" className="p-4 text-sm text-destructive">{logKaryawan.error}</p>}
  {logKaryawan.loading?<p className="ta-vide">Memuat riwayat…</p>:
    <table className="ta-table"><thead><tr><th>Waktu WIB</th><th>Karyawan</th><th>Tindakan</th></tr></thead><tbody>
    {logKaryawan.rows.filter(x=>x.entity_type==='employees').slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,100)
      .map(log=><tr key={log.id}><td>{new Date(log.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'})}</td>
      <td>{semua.rows.find(k=>k.id===log.entity_id)?.employee_id??'Data karyawan lama'}</td><td>{log.action==='buat'?'Pendaftaran':log.action==='ubah'?'Perubahan data':log.action}</td></tr>)}
    </tbody></table>}
  {!logKaryawan.loading&&!logKaryawan.rows.some(x=>x.entity_type==='employees')&&<p className="ta-vide">Belum ada riwayat karyawan yang tercatat.</p>}
 </div>}
 </section></div>
 {detail&&<DetailKaryawan key={detail.id} item={detail} posisi={labelPosisi[detail.position]} onClose={()=>setDetail(null)}/>}
 {open&&<div className="fk-modal"><section className="fk-modal-panel" role="dialog" aria-modal="true" aria-labelledby="fk-modal-judul"><header className="fk-modal-kepala"><div><h2 id="fk-modal-judul">{item?'Ubah Data Karyawan':'Pendaftaran Karyawan Baru'}</h2><p>{item?'Perbarui data anggota tim dan akses sistemnya.':'Tambah anggota tim baru dan atur akses sistemnya.'}</p></div></header><div className="fk-modal-isi"><FormKaryawan key={item?.id??'baru'} item={item} posisiAwal={bagian??'receptionist'} semua={semua.rows} onSelesai={async s=>{setOpen(false);if(s)await refresh()}}/></div></section></div>}<ActionResultDialog result={result} onClose={()=>setResult(null)}/></Kerangka>}
