import {createRoot} from 'react-dom/client';
import '@/styles.css';
import {SidebarGroups} from '@/components/sidebar-groups';
import {LayoutGrid} from 'lucide-react';
import {KinerjaKaryawanPreview} from '@/components/kinerja-karyawan-preview';
const el=document.getElementById('root');
if(!el)throw Error('Missing harness root');
const sidebar=location.search.includes('sidebar=1');
const menu=['/','/kamar','/booking','/transaksi','/tamu','/housekeeping','/keuangan','/kinerja-karyawan','/laporan','/karyawan','/pengaturan'].map((ke,i)=>({ke,label:['Dashboard','Kamar','Booking','Transaksi','Tamu','Housekeeping','Keuangan','Kinerja Karyawan','Laporan','Tim & Akses','Pengaturan'][i],ikon:LayoutGrid}));
createRoot(el).render(sidebar?<aside className="fixed inset-y-0 left-0 flex w-[228px] flex-col overflow-hidden border-r border-gold/15" style={{background:'var(--sidebar-mewah)'}}>
<div className="b25-sidebar-brand relative px-5"><div className="text-center leading-tight"><div className="mx-auto h-[47px] w-[146px] border border-gold/20 flex items-center justify-center">Baturaden 25</div><div className="mt-1 text-[0.52rem] text-gold">MANAJEMEN</div><p className="mt-2.5 text-[0.72rem]">Nyaman Seperti di Rumah Sendiri</p></div></div><div className="h-px bg-gold/20"/>
<SidebarGroups menu={menu} renderLink={m=><a href={m.ke} className="b25-sidebar-link group relative flex items-center gap-2 rounded-lg px-2 text-[0.84rem]"><span className="b25-sidebar-icon grid shrink-0 place-items-center rounded-md"><m.ikon size={17}/></span><span className="flex-1 truncate">{m.label}</span></a>}/>
<div className="b25-sidebar-announcement"><div><p className="text-sm font-semibold text-gold">Pengumuman Owner</p><p className="line-clamp-2 text-[0.8rem] leading-snug">Contoh pengumuman operasional untuk seluruh tim.</p><p className="text-[0.7rem]">24 Desember 2026</p><button className="text-xs">Lihat</button></div></div></aside>:<main className="mx-auto max-w-[1480px] p-3 sm:p-6"><KinerjaKaryawanPreview/></main>);
