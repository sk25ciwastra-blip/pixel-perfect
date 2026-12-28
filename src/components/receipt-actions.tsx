import { useRef, useState } from 'react';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePremiumConfirmation } from '@/components/premium-confirmation';
import { featureFlags } from '@/lib/feature-flags';
import { openReceiptPrintWindow, printReceiptBatch, receiptPaymentIds, printReceiptSelfTest } from '@/lib/receipt-print';
import { openPos58OfficialPreview, openPos58OfficialPrint, openPos58OfficialCopies, hasPos58PhysicalRequests, selectPos58Inbox } from '@/lib/pos58-official-download';

function ReceiptAction({ paymentIds, transactionNumber, label, oneReceipt = false, onPrepared, compact = false, disabled = false, onStatus }: {
  paymentIds?: string[];
  transactionNumber?: string;
  label: string;
  /** One confirmation = one official receipt; never the browser print path. */
  oneReceipt?: boolean;
  onPrepared?: () => void;
  compact?: boolean;
  disabled?: boolean;
  onStatus?: (message: string) => void;
}) {
  const askConfirmation = usePremiumConfirmation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const keys = useRef(new Map<string, string>());
  const inFlight = useRef(false);
  if (!featureFlags.receipt58mm && !compact) return null;
  const blocked = disabled || !featureFlags.receipt58mm || (!transactionNumber && !paymentIds?.length);
  function report(message: string, failure = false) {
    if (onStatus) onStatus(message);
    else if (failure) setError(message);
    else setNotice(message);
  }

  async function print() {
    if (blocked || inFlight.current) return;
    inFlight.current = true;
    let popup: Window | null = null;
    try {
      setBusy(true);
      setError('');
      setNotice('');
      onStatus?.('');
      if (import.meta.env['VITE_POS58_OFFICIAL_PHYSICAL_ENABLED'] === 'true') {
        const folder = await selectPos58Inbox();
        const ids = transactionNumber ? await receiptPaymentIds(transactionNumber) : paymentIds ?? [];
        let copy = false;
        if (await hasPos58PhysicalRequests(ids, oneReceipt)) {
          const answer = await askConfirmation({
            title: 'Cetak Struk',
            description: 'Ulangi permintaan jika struk belum keluar. Untuk mencetak lagi struk yang sudah dikirim ke printer, pilih Cetak Salinan.',
            confirmLabel: 'Ulangi Permintaan',
            alternativeLabel: 'Cetak Salinan',
            cancelLabel: 'Batal',
          });
          if (answer === null) return;
          if (answer === 'alternative') {
            const confirmed = await askConfirmation({
              title: 'Konfirmasi Cetak Ulang',
              description: 'Pastikan hasil semua cetakan sebelumnya telah diperiksa dan antrean printer kosong. Salinan menggunakan nomor cetak baru, tanpa mengubah transaksi atau pembayaran.',
              confirmLabel: 'Cetak Salinan',
              cancelLabel: 'Batal',
            });
            if (confirmed === null) return;
            copy = true;
          }
        }
        if (copy) await openPos58OfficialCopies(ids, folder, true, undefined, oneReceipt);
        else await openPos58OfficialPrint(ids, folder, undefined, oneReceipt);
        onPrepared?.();
        report('Paket struk resmi dikirim ke unduhan. Periksa Pendamping POS58 dan hasil fisik. Klik Cetak Struk lagi untuk mengulangi permintaan atau membuat salinan.');
        return;
      }
      if (import.meta.env['VITE_POS58_OFFICIAL_PREVIEW_ENABLED'] === 'true') {
        const folder = await selectPos58Inbox();
        const ids = transactionNumber ? await receiptPaymentIds(transactionNumber) : paymentIds ?? [];
        await openPos58OfficialPreview(ids, folder, undefined, oneReceipt);
        onPrepared?.();
        report('Paket dikirim ke folder Pendamping POS58 untuk pratinjau. Status fisik belum terverifikasi.');
        return;
      }
      if (oneReceipt) throw new Error('Cetak resmi POS58 belum aktif di perangkat ini. Gunakan PDF A5; jangan ulangi pembayaran.');
      // Keep this synchronous with the click, before any lookup or RPC.
      popup = openReceiptPrintWindow();
      const ids = transactionNumber ? await receiptPaymentIds(transactionNumber) : paymentIds ?? [];
      await printReceiptBatch(ids, popup, keys.current);
      onPrepared?.();
    } catch (failure) {
      if (popup && !popup.closed) popup.close();
      report(failure instanceof Error ? failure.message : 'Struk gagal disiapkan.', true);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (compact) return <span className="inline-flex shrink-0" title={blocked ? 'Cetak Struk tidak tersedia' : busy ? 'Menyiapkan struk…' : label}>
    <Button type="button" variant="ghost" size="icon" aria-label={label} disabled={busy || blocked} onClick={() => void print()}
      className="grid size-7 shrink-0 place-items-center rounded-lg border border-current/40 bg-[var(--pil-tombol,var(--secondary))] text-gold-light transition hover:border-current focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-30 disabled:grayscale">
      <Printer className="size-4" />
    </Button>
  </span>;

  return <span className="inline-flex flex-wrap items-center gap-2">
    <Button type="button" variant="outline" size="sm" disabled={busy || blocked} onClick={() => void print()}>
      <Printer className="size-4" />{busy ? 'Menyiapkan…' : label}
    </Button>
    {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    {notice && <span role="status" className="text-xs">{notice}</span>}
  </span>;
}

export function ReceiptTransactionButton({ transactionNumber, label = 'Cetak Struk', onPrepared }: { transactionNumber: string; label?: string; onPrepared?: () => void }) {
  return <ReceiptAction transactionNumber={transactionNumber} label={label} {...(onPrepared ? { onPrepared } : {})} />;
}

export function ReceiptDashboardButton({ transactionNumber, disabled, onStatus }: { transactionNumber: string; disabled: boolean; onStatus: (message: string) => void }) {
  return <ReceiptAction transactionNumber={transactionNumber} label="Cetak Struk" compact disabled={disabled} onStatus={onStatus} />;
}

export function ReceiptPrintButton({ paymentId }: { paymentId: string }) {
  return <ReceiptAction paymentIds={[paymentId]} label="Cetak Struk" />;
}

export function ReceiptPaymentsButton({ paymentIds, label = 'Cetak Struk', oneReceipt = false }: { paymentIds: string[]; label?: string; oneReceipt?: boolean }) {
  return <ReceiptAction paymentIds={paymentIds} label={label} oneReceipt={oneReceipt} />;
}

export function ReceiptHistoryButton({ transactionNumber }: { transactionNumber: string }) {
  return <ReceiptAction transactionNumber={transactionNumber} label="Cetak Riwayat" />;
}

/** Only mounted from Owner-allowed UI; does not change finance data or receipt counters. */
export function ReceiptPrinterTestButton() {
  const [error, setError] = useState('');
  async function testPrint() {
    setError('');
    try {
      await printReceiptSelfTest();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Jendela cetak uji gagal dibuka.');
    }
  }
  return <span className="inline-flex flex-wrap items-center gap-2">
    <Button type="button" variant="outline" size="sm" onClick={testPrint} title="Uji printer 58 mm. Contoh DEMO, tidak menyimpan pembayaran atau nomor salinan.">
      <Printer className="size-4" />Tes Printer 58 mm
    </Button>
    {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
  </span>;
}
