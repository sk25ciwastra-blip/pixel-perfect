import { useState } from 'react';
import { PesanTemplateKonfirmasi } from '@/components/pesan-template-konfirmasi';
import { CheckCircle2, Download, Printer, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { usePaymentConfirmation } from '@/lib/use-payment-confirmation';
import '@/components/checkin-confirmation-actions.css';

type Hook = ReturnType<typeof usePaymentConfirmation>;
// Scoped to the confirmation dialog; do not change the shared Button sizing.
const actionClass = 'b25-confirmation-action h-auto min-h-11 w-full min-w-0 whitespace-normal break-words px-2 py-2 text-center leading-tight';
const wib = (v: string | null) => v ? new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(v)) + ' WIB' : '—';

/** PDF + WhatsApp manual steps; server revalidates role, Training and the chosen transaction. */
export function AksiPdfStruk({ hook, transactionId, ringkas = false }: { hook: Hook; transactionId: string; ringkas?: boolean }) {
  const [busy, setBusy] = useState<'' | 'pdf' | 'jpg' | 'wa'>('');
  const [unduh, setUnduh] = useState(false);
  const [ledgerRevisiPdf, setLedgerRevisiPdf] = useState('');
  const [pesan, setPesan] = useState('');
  const [digitalReady, setDigitalReady] = useState(false);
  const [draft, setDraft] = useState('');
  if (!hook.pdfAvailable) return <p className="rounded-lg border border-gold/25 px-3 py-2 text-xs text-muted-foreground">PDF untuk Owner, Supervisor aktif, dan Receptionist aktif; Training tidak diizinkan. Cetak Struk/Selesai tetap tersedia.</p>;
  const jalankan = async (jenis: 'pdf' | 'jpg' | 'wa') => {
    if (busy) return; setBusy(jenis); setPesan(''); setDraft('');
    if (jenis !== 'wa') setDigitalReady(false);
    try {
      if (jenis === 'pdf') { const data = await hook.download(transactionId); setLedgerRevisiPdf(data.ledgerRevision); setUnduh(true); setDigitalReady(true); setPesan('PDF dibuat. Periksa folder unduhan perangkat.'); }
      else if (jenis === 'jpg') { await hook.downloadJpg(transactionId); setDigitalReady(true); setPesan('JPG dibuat. Periksa folder unduhan perangkat.'); }
      else if (ringkas) { const result = await hook.openDigitalWhatsApp(transactionId); setDraft(result.message); setPesan('Tujuan WhatsApp disiapkan. Periksa nomor, salin draf bila perlu dan lampirkan bukti manual.'); }
      else await hook.openWhatsApp(transactionId);
    } catch (e) { if (jenis === 'pdf') { setUnduh(false); setLedgerRevisiPdf(''); } setPesan(e instanceof Error ? e.message : 'Gagal.'); }
    finally { setBusy(''); }
  };
  return (
    <div className="space-y-2">
      <div className="grid min-w-0 grid-cols-1 gap-2 min-[360px]:grid-cols-2">
        <Button type="button" variant="outline" size="sm" className={actionClass} disabled={!!busy} onClick={() => void jalankan('pdf')}><Download />{busy === 'pdf' ? 'Menyiapkan...' : ringkas ? 'Unduh PDF' : '1. Unduh PDF'}</Button>
        {ringkas ? (
          <Button type="button" variant="outline" size="sm" className={actionClass} disabled={!!busy} onClick={() => void jalankan('jpg')}><Download />{busy === 'jpg' ? 'Menyiapkan...' : 'Unduh JPG'}</Button>
        ) : (
          <Button type="button" variant="outline" size="sm" className={actionClass} disabled={!!busy || !unduh} onClick={() => void jalankan('wa')}><MessageCircle />2. Buka WhatsApp</Button>
        )}
      </div>
      {ringkas && <Button type="button" variant="outline" size="sm" className={actionClass} disabled={!!busy || !digitalReady} onClick={() => void jalankan('wa')}><MessageCircle />{busy === 'wa' ? 'Memverifikasi…' : 'Buka WhatsApp'}</Button>}
      {draft && <textarea aria-label="Draf WhatsApp" readOnly value={draft} rows={5} className="w-full rounded-md border p-2 text-xs" />}
      <p className="text-[11px] text-muted-foreground">{ringkas ? 'Unduh bukti pembayaran dalam format PDF atau JPG, lalu bagikan kepada tamu melalui WhatsApp.' : 'Lampirkan PDF secara manual. Belum otomatis terkirim.'}</p>
      {unduh && ledgerRevisiPdf && <PesanTemplateKonfirmasi transactionId={transactionId} pdfReady={unduh} expectedLedgerRevision={ledgerRevisiPdf} />}
      {pesan && <p role="status" className="text-xs text-foreground/90">{pesan}</p>}
    </div>
  );
}

export function TombolCetakStruk({ hook, transactionNumber }: { hook: Hook; transactionNumber: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  if (!hook.thermalAvailable) return <Button type="button" variant="outline" disabled title="Cetak struk belum aktif" aria-label="Cetak Struk — belum aktif" className={actionClass}><Printer aria-hidden="true" /><span className="min-w-0">Cetak Struk</span></Button>;
  return (
    <div className="b25-confirmation-print-cell min-w-0 space-y-1">
      <Button type="button" variant="outline" className={actionClass} disabled={busy} onClick={async () => { if (busy) return; setBusy(true); setErr(''); setNotice(''); try { await hook.print(transactionNumber); setNotice(import.meta.env['VITE_POS58_OFFICIAL_PHYSICAL_ENABLED'] === 'true' ? 'Paket cetak diserahkan ke Pendamping POS58. Periksa hasil fisik; belum terkonfirmasi.' : import.meta.env['VITE_POS58_OFFICIAL_PREVIEW_ENABLED'] === 'true' ? 'Paket pratinjau diserahkan ke Pendamping POS58. Tidak ada cetak fisik.' : 'Dialog cetak dibuka. Periksa hasil fisik printer.'); } catch (e) { setErr(e instanceof Error ? e.message : 'Cetak gagal.'); } finally { setBusy(false); } }}><Printer aria-hidden="true" /><span className="min-w-0">{busy ? 'Mencetak…' : 'Cetak Struk'}</span></Button>
      {notice && <p role="status" className="break-words text-xs text-muted-foreground">{notice}</p>}
      {err && <p role="alert" className="break-words text-xs text-bahaya-foreground">{err}</p>}
    </div>
  );
}

/** Shown from hook state after the existing check-in RPC succeeded; never re-runs check-in. */
export function DialogCheckInBerhasil({ hook }: { hook: Hook }) {
  const { state } = hook;
  const [kirim, setKirim] = useState(false);
  if (state.status === 'closed' || !state.identity) return null;
  const id = state.identity;
  const selesai = () => { setKirim(false); hook.clear(); };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) selesai(); }}>
      <DialogContent hideCloseButton className="b25-checkin-confirmation w-[calc(100%_-_2rem)] max-w-md max-h-[calc(100dvh_-_2rem)] overflow-y-auto rounded-xl p-4 sm:p-6">
        <DialogHeader className="items-center text-center">
          <span className="grid size-11 place-items-center rounded-full border border-gold/50 text-gold"><CheckCircle2 className="size-6" strokeWidth={1.6} /></span>
          <DialogTitle className="font-serif text-xl">Check-in Berhasil</DialogTitle>
          <DialogDescription className="font-mono text-gold">{id.transactionNumber}</DialogDescription>
        </DialogHeader>
        {state.status === 'loading' && <p className="text-center text-sm text-muted-foreground">Check-in berhasil; menyiapkan informasi...</p>}
        {state.status === 'error' && (
          <div className="space-y-2 rounded-lg border border-v0-warning/40 px-3 py-2 text-sm">
            <p>Check-in <b>SUDAH BERHASIL</b>. Data refresh belum tersedia: {state.error}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void hook.captureCheckInSuccess(id)}>Muat ulang informasi</Button>
          </div>
        )}
        {state.status === 'ready' && state.checkIn && (
          <dl className="grid min-w-0 grid-cols-2 gap-3 rounded-lg border border-gold/25 p-3 text-sm [&>div]:min-w-0 [&_dd]:break-words">
            <div><dt className="text-xs text-muted-foreground">Check-in</dt><dd className="font-semibold">{wib(state.checkIn.started_at)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Batas Check-out</dt><dd className="font-semibold">{wib(state.checkIn.ends_at)}</dd></div>
          </dl>
        )}
        <div className="b25-confirmation-actions" role="group" aria-label="Aksi Check-in Berhasil">
          <TombolCetakStruk hook={hook} transactionNumber={id.transactionNumber} />
          <Button type="button" variant="outline" className={actionClass} aria-expanded={kirim} onClick={() => setKirim((k) => !k)}><MessageCircle aria-hidden="true" /><span className="min-w-0">Kirim Struk</span></Button>
          <Button type="button" className={actionClass + ' b25-confirmation-done'} onClick={selesai}>Selesai</Button>
        </div>
        {!hook.thermalAvailable && <p className="-mt-2 text-center text-xs text-muted-foreground">Cetak struk belum aktif.</p>}
        {kirim && <AksiPdfStruk hook={hook} transactionId={id.transactionId} />}
      </DialogContent>
    </Dialog>
  );
}
