import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import '@/components/sidebar-groups.css';

export type SidebarEntry = { ke:string; label:string; ikon:LucideIcon; ownerSaja?:boolean };
const groups = [
  { label:'Utama', paths:['/'] },
  { label:'Operasional', paths:['/kamar','/booking','/transaksi','/tamu','/housekeeping','/food-beverage'] },
  { label:'Manajemen', paths:['/keuangan','/kinerja-karyawan','/laporan','/karyawan'] },
  { label:'Sistem', paths:['/pengaturan'] },
];
export function SidebarGroups({menu,renderLink}:{menu:SidebarEntry[];renderLink:(item:SidebarEntry)=>ReactNode}) {
  return <nav className="b25-sidebar-groups relative flex-1 min-h-0 overflow-y-auto" aria-label="Menu utama">
    {groups.map(group=>{
      const items=group.paths.flatMap(path=>menu.filter(item=>item.ke===path));
      if(!items.length)return null;
      return <section key={group.label} className="b25-sidebar-group" aria-label={group.label}>
        <h2>{group.label}</h2>
        {items.map(item=><div key={item.ke}>{renderLink(item)}</div>)}
      </section>;
    })}
  </nav>;
}
