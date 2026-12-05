import { useRef, useState } from 'react';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { featureFlags } from '@/lib/feature-flags';
import { openReceiptPrintWindow, printReceiptBatch, receiptPaymentIds, printReceiptSelfTest } from '@/lib/receipt-print';

function ReceiptAction({ paymentIds, transactionNumber, label }: {
  paymentIds?: string[];
  transactionNumber?: string;
  label: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const keys = useRef(new Map<string, string>());
  const inFlight = useRef(false);
  if (!featureFlags.receipt58mm) return null;

  async function print() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    let popup: Window | null = null;
    try {
      if (import.meta.env['VITE_POS58_OFFICIAL_PREVIEW_ENABLED'] === 'true') {
        const { openPos58OfficialPreview } = await import('@/lib/pos58-official-download');
        const ids = transactionNumber ? await receiptPaymentIds(transactionNumber) : paymentIds ?? [];
        await openPos58OfficialPreview(ids);
        setNotice('Paket pratinjau siap. Buka di Pendamping POS58. Status fisik belum terverifikasi.');
        return;
      }
      // Keep this synchronous with the click, before any lookup or RPC.
      popup = openReceiptPrintWindow();
      const ids = transactionNumber ? await receiptPaymentIds(transactionNumber) : paymentIds ?? [];
      await printReceiptBatch(ids, popup, keys.current);
    } catch (failure) {
      if (popup && !popup.closed) popup.close();
      setError(failure instanceof Error ? failure.message : 'Struk gagal disiapkan.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <span className="inline-flex flex-wrap items-center gap-2">
    <Button type="button" variant="outline" size="sm" disabled={busy || (!transactionNumber && !paymentIds?.length)} onClick={() => void print()}>
      <Printer className="size-4" />{busy ? 'Menyiapkan…' : label}
    </Button>
    {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    {notice && <span role="status" className="text-xs">{notice}</span>}
  </span>;
}

export function ReceiptTransactionButton({ transactionNumber, label = 'Cetak Struk' }: { transactionNumber: string; label?: string }) {
  return <ReceiptAction transactionNumber={transactionNumber} label={label} />;
}

export function ReceiptPrintButton({ paymentId }: { paymentId: string }) {
  return <ReceiptAction paymentIds={[paymentId]} label="Cetak Struk" />;
}

export function ReceiptHistoryButton({ transactionNumber }: { transactionNumber: string }) {
  return <ReceiptAction transactionNumber={transactionNumber} label="Cetak Riwayat" />;
}

/** Only mounted from Owner-allowed UI; does not change finance data or receipt counters. */
export function ReceiptPrinterTestButton() {
  const [error, setError] = useState('');
  function testPrint() {
    setError('');
    try {
      printReceiptSelfTest();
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
