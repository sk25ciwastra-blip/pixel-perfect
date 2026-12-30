import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLocation } from '@tanstack/react-router';
import { Moon, Sun } from 'lucide-react';

type Mode = 'pagi' | 'malam';
const kunci = 'b25-mode-tampilan';
const ModeContext = createContext<{ mode: Mode; pilih: (mode: Mode) => void; siap: boolean }>({ mode: 'malam', pilih: () => {}, siap: false });

export function ModeTampilanProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>('malam');
  const [siap, setSiap] = useState(false);
  const { pathname } = useLocation();
  const dikecualikan = pathname === '/auth' || pathname === '/reset-password' || pathname.startsWith('/pesan-dapur');
  useEffect(() => {
    try { if (localStorage.getItem(kunci) === 'pagi') setMode('pagi'); } catch { /* Storage can be unavailable; manual selection still works. */ }
    setSiap(true);
    const sinkron = (event: StorageEvent) => {
      if (event.key === kunci) setMode(event.newValue === 'pagi' ? 'pagi' : 'malam');
    };
    window.addEventListener('storage', sinkron);
    return () => window.removeEventListener('storage', sinkron);
  }, []);
  useEffect(() => {
    document.documentElement.dataset['modeTampilan'] = dikecualikan ? 'malam' : mode;
    return () => { delete document.documentElement.dataset['modeTampilan']; };
  }, [mode, dikecualikan]);
  const pilih = (next: Mode) => {
    setMode(next);
    try { localStorage.setItem(kunci, next); } catch { /* Keep the selection for this visit. */ }
  };
  return <ModeContext.Provider value={{ mode: dikecualikan ? 'malam' : mode, pilih, siap }}>{children}</ModeContext.Provider>;
}

export const useModeTampilan = () => useContext(ModeContext);

export function PemilihModeTampilan() {
  const { mode, pilih, siap } = useModeTampilan();
  return <section aria-labelledby="judul-mode-tampilan" className="panel-mewah p-5 sm:p-6">
    <h2 id="judul-mode-tampilan" className="font-serif text-2xl text-gold-light">Mode Tampilan</h2>
    <p className="mb-4 mt-2 text-sm text-muted-foreground">Pilih suasana aplikasi secara manual. Pilihan berlaku pada perangkat ini; tampilan login tetap seperti semula.</p>
    <div role="group" aria-label="Pilihan mode tampilan" className="grid gap-3 sm:grid-cols-2">
      {([{ nilai: 'pagi', judul: 'Mode Pagi', keterangan: 'Panorama pagi dan aksen biru langit.', Ikon: Sun }, { nilai: 'malam', judul: 'Mode Malam', keterangan: 'Panorama malam dan aksen emas champagne.', Ikon: Moon }] as const).map(({ nilai, judul, keterangan, Ikon }) =>
        <button key={nilai} type="button" aria-pressed={mode === nilai} disabled={!siap} onClick={() => pilih(nilai)} className="mode-tampilan-pilihan">
          <Ikon className="size-6 shrink-0 text-gold" aria-hidden="true" />
          <span className="min-w-0 flex-1 text-left"><span className="block text-sm font-semibold">{judul}</span><span className="mt-1 block text-xs text-muted-foreground">{keterangan}</span></span>
          {mode === nilai && <span className="text-xs font-semibold text-gold-light">Aktif</span>}
        </button>)}
    </div>
  </section>;
}