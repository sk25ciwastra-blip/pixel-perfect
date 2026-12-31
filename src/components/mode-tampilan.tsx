import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLocation } from '@tanstack/react-router';
import { ChevronRight, Moon, Sun, Palette } from 'lucide-react';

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
  const [buka, setBuka] = useState(false);
  return <section aria-labelledby="judul-mode-tampilan">
    <h2 id="judul-mode-tampilan" className="font-serif text-2xl text-gold-light">Tampilan</h2>
    <div className="mb-4 mt-2 h-px w-20 bg-gold" />
    <div className="atur-grid">
      <button type="button" className="atur-kartu mode-tampilan-buka text-left" aria-expanded={buka} aria-controls="pilihan-mode-tampilan" onClick={() => setBuka(!buka)}>
        <span className="atur-medali"><Palette className="size-5" aria-hidden="true" /></span>
        <span className="min-w-0 flex-1"><span className="atur-judul block">Ganti Mode</span><span className="atur-ket block">{mode === 'pagi' ? 'Mode Pagi' : 'Mode Malam'} · Pilih suasana aplikasi.</span></span>
        <ChevronRight className={`size-5 shrink-0 text-gold-krem ${buka ? 'rotate-90' : ''}`} aria-hidden="true" />
      </button>
    </div>
    <div id="pilihan-mode-tampilan" hidden={!buka}>
      <p className="mb-3 mt-4 text-sm text-muted-foreground">Pilihan berlaku pada perangkat ini. Tampilan login tetap seperti semula.</p>
      <div role="group" aria-label="Pilihan mode tampilan" className="atur-grid">
      {([{ nilai: 'malam', judul: 'Mode Malam', keterangan: 'Panorama malam dan aksen emas champagne.', Ikon: Moon }, { nilai: 'pagi', judul: 'Mode Pagi', keterangan: 'Panorama pagi dan aksen biru langit.', Ikon: Sun }] as const).map(({ nilai, judul, keterangan, Ikon }) =>
        <button key={nilai} type="button" aria-pressed={mode === nilai} disabled={!siap} onClick={() => pilih(nilai)} className="atur-kartu mode-tampilan-pilihan text-left">
          <span className="atur-medali"><Ikon className="size-5" aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="atur-judul block">{judul}</span><span className="atur-ket block">{keterangan}</span></span>
          {mode === nilai && <span className="atur-lencana">Aktif</span>}
        </button>)}
      </div>
    </div>
  </section>;
}

/** Quick access to the same manual choice; the Pengaturan selector stays untouched. */
export function PintasanModeTampilan({ ringkas = false }: { ringkas?: boolean }) {
  const { mode, pilih, siap } = useModeTampilan();
  const kePagi = mode !== 'pagi';
  const Ikon = kePagi ? Sun : Moon;
  const judul = kePagi ? 'Mode Pagi' : 'Mode Malam';
  return <button
    type="button"
    disabled={!siap}
    onClick={() => pilih(kePagi ? 'pagi' : 'malam')}
    aria-label={`Ganti ke ${judul}`}
    title={`Ganti ke ${judul}`}
    className={`mode-tampilan-pintasan inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-gold/25 bg-background/55 text-xs font-medium text-foreground backdrop-blur-md transition-colors hover:border-gold/50 hover:text-gold-light disabled:opacity-60 ${ringkas ? 'size-9 px-0' : 'px-3 py-2'}`}
  >
    <Ikon className="size-4 shrink-0 text-gold" aria-hidden="true" />
    {!ringkas && <span className="hidden sm:inline">{judul}</span>}
  </button>;
}