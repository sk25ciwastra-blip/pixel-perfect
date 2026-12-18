import { useRef, useState } from 'react';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePremiumConfirmation } from '@/components/premium-confirmation';
import { featureFlags } from '@/lib/feature-flags';
import { openReceiptPrintWindow, printReceiptBatch, receiptPaymentIds, printReceiptSelfTest } from '@/lib/receipt-print';
import { openPos58OfficialPreview, openPos58OfficialPrint, openPos58OfficialCopy, selectPos58Inbox } from '@/lib/pos58-official-download';

function ReceiptAction({ paymentIds, transactionNumber, label, allowCopy = false }: {
  paymentIds?: string[];
  transactionNumber?: string;
  label: string;
  allowCopy?: boolean;
}) {
  const askConfirmation = usePremiumConfirmation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const keys = useRef(new Map<string, string>());
  const inFlight = useRef(false);
  if (!featureFlags.receipt58mm) return null;

  const canCopy = allowCopy && paymentIds?.length === 1 && !transactionNumber &&
    import.meta.env['VITE_POS58_OFFICIAL_PHYSICAL_ENABLED'] === 'true';

  async function print(copy = false) {
    if (inFlight.current) return;
    if (copy && !canCopy) return;
    inFlight.current = true;
    let popup: Window | null = null;
    try {
      if (copy) {
        const answer = await askConfirmation({
          title: 'Cetak Salinan Struk?',
          description: 'Lanjut hanya jika cetakan terakhir untuk pembayaran ini benar-benar sudah keluar dan antrean printer kosong. Jangan pilih salinan jika hasil sebelumnya belum pasti.',
          confirmLabel: 'Cetak Salinan',
          cancelLabel: 'Batal',
        });
        if (answer === null) return;
      }
      setBusy(true);
      setError('');
      setNotice('');
      if (import.meta.env['VITE_POS58_OFFICIAL_PHYSICAL_ENABLED'] === 'true') {
        const folder = await selectPos58Inbox();
        const ids = transactionNumber ? await receiptPaymentIds(transactionNumber) : paymentIds ?? [];
        if (copy) await openPos58OfficialCopy(ids[0]!, folder, true);
        else await openPos58OfficialPrint(ids, folder);
        setNotice('Paket struk resmi diunduh. Periksa hasil fisik dan antrean. Untuk paket kedaluwarsa yang dipastikan belum dikirim, gunakan Cetak Struk pada tab ini untuk mengulang permintaan yang sama. Cetak Salinan hanya setelah cetakan terakhir keluar.');
        return;
      }
      if (import.meta.env['VITE_POS58_OFFICIAL_PREVIEW_ENABLED'] === 'true') {
        const folder = await selectPos58Inbox();
        const ids = transactionNumber ? await receiptPaymentIds(transactionNumber) : paymentIds ?? [];
        await openPos58OfficialPreview(ids, folder);
        setNotice('Paket dikirim ke folder Pendamping POS58 untuk pratinjau. Status fisik belum terverifikasi.');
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
    {canCopy && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void print(true)}>
      <Printer className="size-4" />Cetak Salinan
    </Button>}
    {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    {notice && <span role="status" className="text-xs">{notice}</span>}
  </span>;
}

export function ReceiptTransactionButton({ transactionNumber, label = 'Cetak Struk' }: { transactionNumber: string; label?: string }) {
  return <ReceiptAction transactionNumber={transactionNumber} label={label} />;
}

export function ReceiptPrintButton({ paymentId }: { paymentId: string }) {
  return <ReceiptAction paymentIds={[paymentId]} label="Cetak Struk" allowCopy />;
}

export function ReceiptPaymentsButton({ paymentIds, label = 'Cetak Struk' }: { paymentIds: string[]; label?: string }) {
  return <ReceiptAction paymentIds={paymentIds} label={label} />;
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
