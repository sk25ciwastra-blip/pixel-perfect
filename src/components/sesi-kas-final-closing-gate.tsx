import { Link } from '@tanstack/react-router';
import { AlertTriangle, CalendarClock, Landmark, LockKeyhole, Wallet, ChevronRight } from 'lucide-react';
import { useSesiKasKonteks } from '@/lib/sesi-kas';
import { usePeran } from '@/lib/peran';

/**
 * Presentation-level operator lock across midnight WIB. The app's shared cash
 * context also returns an empty sessionId for overdue sessions, preventing
 * regular transactions from reusing yesterday's drawer.
 *
 * Never auto-closes or alters cash: shortages, allocations and FINAL snapshots remain within
 * the authorized server-side Finance RPC.
 */
export function SesiKasFinalClosingGate({ route }: { route: string }) {
  const { activeSession, pastMidnight, hariWib, continuationUntilWib } = useSesiKasKonteks();
  const { training } = usePeran();
  // Only the single approved, server-expiring continuation can remove the
  // midnight overlay. Show the operator that both WIB dates are combined.
  if (activeSession && continuationUntilWib && !pastMidnight && !training.is_training) {
    if (route !== '/keuangan') return null;
    return (
      <div role="status" className="sticky top-2 z-40 mx-auto mb-4 max-w-5xl rounded-xl border border-gold/40 bg-[#241e13] px-4 py-3 text-sm text-[#f9e2b1] shadow-[0_8px_25px_rgba(0,0,0,.25)]">
        <strong>Sesi kas dilanjutkan sementara — disetujui Owner</strong>
        <p className="mt-1 text-xs leading-relaxed">Sesi {activeSession.operational_date} tetap OPEN dan mencatat semua pembayaran hingga akhir {continuationUntilWib} WIB. Final Closing dilakukan pukul 00.00 WIB pada pergantian hari berikutnya, dengan gabungan dua hari. Uang kas dan catatan pembayaran tidak otomatis berubah.</p>
      </div>
    );
  }
  if (!pastMidnight || !activeSession || training.is_training) return null;

  if (route === '/keuangan') return (
    <aside role="alert" aria-label="Final Closing wajib"
      className="relative sticky top-2 z-40 mx-auto mb-3 flex max-w-5xl flex-wrap items-center gap-3 overflow-hidden rounded-2xl border border-[#c6a367]/55 bg-gradient-to-br from-[#3b3020] via-[#211b15] to-[#141311] px-3 py-3 text-[#fdf1d9] shadow-[inset_0_1px_0_rgba(255,231,175,.25),0_12px_27px_rgba(0,0,0,.39)] sm:flex-nowrap sm:px-4">
      <span className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[#eed093]/65 to-transparent" aria-hidden="true" />
      <span className="relative inline-grid size-9 shrink-0 place-items-center rounded-xl border border-[#d3ac66]/50 bg-gradient-to-br from-[#654c2a] to-[#2b2318] text-[#f4d38b] shadow-[inset_0_1px_0_rgba(255,245,201,.27),0_5px_11px_rgba(0,0,0,.3)]">
        <AlertTriangle size={17} aria-hidden="true" />
      </span>
      <div className="relative min-w-0 flex-1">
        <strong className="block text-sm font-semibold leading-snug">Final Closing wajib · {activeSession.operational_date}</strong>
        <p className="mt-0.5 text-[11px] leading-snug text-[#dfc9a4]">Hari sudah berganti ke {hariWib} WIB. Finalkan sesi, bagi nominal Setor dan Dibawa, lalu lanjut ke sesi berikutnya.</p>
      </div>
      <Link to="/keuangan" search={{ view: 'Closing' }}
        className="relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#f1d491]/65 bg-gradient-to-b from-[#f8dfaa] via-[#dfbd78] to-[#a97c3a] px-3 py-2.5 text-xs font-bold text-[#241b0d] shadow-[inset_0_1px_0_rgba(255,255,255,.65),0_5px_12px_rgba(0,0,0,.35)] transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f9dfab]">
        Final Closing <ChevronRight size={15} aria-hidden="true" />
      </Link>
    </aside>
  );

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#070707]/85 px-4 py-6 backdrop-blur-md"
      role="presentation">
      <section role="alertdialog" aria-modal="true" aria-labelledby="sesi-midnight-title"
        aria-describedby="sesi-midnight-description"
        className="relative w-full max-w-md overflow-hidden rounded-[26px] border border-[#a78b55]/70 bg-gradient-to-br from-[#2d291f] via-[#141310] to-[#0c0c0c] p-6 text-[#fff9ed] shadow-[0_32px_80px_rgba(0,0,0,.55),inset_0_1px_0_rgba(248,214,150,.18)] sm:p-8">
        <span className="pointer-events-none absolute -right-12 -top-12 size-40 rounded-full bg-[#b79143]/15 blur-3xl" aria-hidden="true" />
        <div className="relative">
          <span className="inline-grid size-14 place-items-center rounded-2xl border border-[#af935b]/60 bg-[#a78b55]/15 text-[#eec879] shadow-[inset_0_1px_0_rgba(255,255,255,.15),0_5px_14px_rgba(0,0,0,.3)]"><CalendarClock className="size-7" aria-hidden="true" /></span>
          <p className="mt-5 text-[10px] font-bold uppercase tracking-[.22em] text-[#d9ba79]">Baturaden 25 Homestay · Sesi Kas</p>
          <h2 id="sesi-midnight-title" className="mt-2 font-serif text-2xl font-bold leading-tight">Waktunya Final Closing</h2>
          <p id="sesi-midnight-description" className="mt-3 text-sm leading-relaxed text-[#f4e1bb]">Hari operasional <strong>{activeSession.operational_date}</strong> sudah berakhir. Sekarang <strong>{hariWib} WIB</strong>. Pekerjaan baru yang memerlukan kas tidak dapat menggunakan sesi lama.</p>
          <div className="mt-5 grid gap-2 rounded-xl border border-[#8a744b]/40 bg-black/20 p-3 text-xs text-[#f8e8cb]">
            <p className="flex items-center gap-2"><Wallet className="size-4 text-[#d9ba79]" /> Periksa nominal Wajib Setor dari sistem</p>
            <p className="flex items-center gap-2"><Landmark className="size-4 text-[#d9ba79]" /> Bagi uang antara Setor Cash/Transfer dan Dibawa</p>
            <p className="flex items-center gap-2"><LockKeyhole className="size-4 text-[#d9ba79]" /> Kirim permintaan Setor, lalu buka sesi kas baru</p>
          </div>
          <Link to="/keuangan" search={{ view: 'Closing' }} autoFocus
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#f9dfab] to-[#c7a05b] px-4 py-3.5 text-sm font-bold text-[#241d14] shadow-[0_8px_22px_rgba(198,156,80,.22)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f9dfab]">
            Buka Final Closing
          </Link>
          <p className="mt-3 text-center text-xs text-[#c8af82]">Tidak ada closing otomatis dan uang kas tidak diubah.</p>
        </div>
      </section>
    </div>
  );
}
