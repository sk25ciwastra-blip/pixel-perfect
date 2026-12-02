import { Link } from '@tanstack/react-router';
import { AlertTriangle, CalendarClock, Landmark, LockKeyhole, Wallet } from 'lucide-react';
import { useSesiKasKonteks } from '@/lib/sesi-kas';
import { usePeran } from '@/lib/peran';

/**
 * Presentation-level operator lock across midnight WIB. The app's shared cash
 * context also returns an empty sessionId for overdue sessions, preventing
 * regular transactions from reusing yesterday's drawer.
 *
 * Never auto-closes or alters cash: physical counting, shortages, allocations
 * and FINAL snapshot remain within the existing authorized Finance RPC.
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
    <div role="alert" className="sticky top-2 z-40 mx-auto mb-4 max-w-5xl rounded-2xl border border-gold/50 bg-[#261b11] p-4 text-sm text-[#fff5df] shadow-[0_12px_30px_rgba(0,0,0,.35)]">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-6 shrink-0 text-[#e7bc72]" aria-hidden="true" />
        <div>
          <strong className="text-base">Final Closing wajib — sesi {activeSession.operational_date}</strong>
          <p className="mt-1 text-xs leading-relaxed">Tanggal operasional sudah berganti ke {hariWib} WIB. Hitung kas fisik, pilih alokasi Setor/Di Laci/Dibawa, lalu finalkan sesi. Setelah FINAL, buka sesi baru untuk melanjutkan transaksi.</p>
          <Link to="/keuangan" search={{ view: 'Closing' }} className="mt-2 inline-flex rounded-lg border border-[#dfb970] px-3 py-2 font-semibold text-[#f5dba7] hover:bg-white/10">Buka Halaman Final Closing</Link>
        </div>
      </div>
    </div>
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
            <p className="flex items-center gap-2"><Wallet className="size-4 text-[#d9ba79]" /> Hitung uang kas fisik dan cocokkan saldo</p>
            <p className="flex items-center gap-2"><Landmark className="size-4 text-[#d9ba79]" /> Tentukan Setor Cash/Transfer, Di Laci, atau Dibawa</p>
            <p className="flex items-center gap-2"><LockKeyhole className="size-4 text-[#d9ba79]" /> Finalkan sesi, kemudian buka sesi kas baru</p>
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
