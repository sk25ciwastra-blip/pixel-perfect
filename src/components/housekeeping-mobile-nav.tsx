import { Link, useRouterState } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { BedDouble, ClipboardList, Ellipsis, History, House, Package, Settings, Wrench, X } from 'lucide-react';
import '@/components/housekeeping-v2.css';

/** Replaces (never stacks with) the global mobile bottom bar for Housekeeping accounts. */
export function HousekeepingMobileNav() {
  const [otherOpen, setOtherOpen] = useState(false);
  const location = useRouterState({ select: (router) => ({
    path: router.location.pathname,
    bagian: (router.location.search as { bagian?: string })?.bagian,
  }) });
  useEffect(() => {
    if (!otherOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOtherOpen(false); };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [otherOpen]);
  const current = location.path === '/housekeeping' ? (location.bagian ?? 'beranda') : null;
  const entries = [
    { bagian: 'beranda' as const, title: 'Beranda', icon: House },
    { bagian: 'status' as const, title: 'Kamar', icon: BedDouble },
    { bagian: 'checklist' as const, title: 'Tugas', icon: ClipboardList },
    { bagian: 'riwayat' as const, title: 'Riwayat', icon: History },
  ];
  return <>
    <nav className="hk-v2-bottom-nav" aria-label="Navigasi Housekeeping">
      {entries.map(({ bagian, title, icon: Icon }) =>
        <Link key={bagian} to="/housekeeping" search={{ bagian }}
          aria-current={current === bagian ? 'page' : undefined}
          className="hk-v2-bottom-link"><Icon aria-hidden="true" /><span>{title}</span></Link>)}
      <button type="button" className="hk-v2-bottom-link" aria-expanded={otherOpen}
        aria-haspopup="dialog" aria-current={['perlengkapan', 'perawatan'].includes(current ?? '') ? 'page' : undefined}
        onClick={() => setOtherOpen(true)}><Ellipsis aria-hidden="true" /><span>Lainnya</span></button>
    </nav>
    {otherOpen && <div className="hk-v2-other-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setOtherOpen(false); }}>
      <section className="hk-v2-other-sheet" role="dialog" aria-modal="true" aria-label="Menu Housekeeping lainnya">
        <header><h2>Menu Lainnya</h2><button type="button" aria-label="Tutup menu" onClick={() => setOtherOpen(false)}><X /></button></header>
        <Link to="/housekeeping" search={{ bagian: 'perlengkapan' }} onClick={() => setOtherOpen(false)}><Package /> Perlengkapan &amp; Laporan Kendala</Link>
        <Link to="/housekeeping" search={{ bagian: 'perawatan' }} onClick={() => setOtherOpen(false)}><Wrench /> Perawatan Berkala</Link>
        <Link to="/pengaturan" onClick={() => setOtherOpen(false)}><Settings /> Pengaturan Akun</Link>
      </section>
    </div>}
  </>;
}
