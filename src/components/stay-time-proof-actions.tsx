import { useRef, useState } from 'react';
import type { ConfirmationDocument } from '@/lib/payment-confirmation-actions';
import { SupplementalProofWhatsApp } from './supplemental-proof-whatsapp';
import { FileText, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { StayTimeActionResult } from '@/components/checkout-time-resolution';
import { printStayTimeReceipts, stayTimePaymentIds } from '@/lib/stay-time-receipt';
import '@/components/stay-time-proof-actions.css';

type Props = {
  transactionId: string;
  transactionNumber: string;
  result: StayTimeActionResult;
  doneText: string;
  onDone: () => void;
};

/** Actions ONLY on the successfully committed settlement; the PDF verifies
 * the authorized full payment ledger and the 58mm print route uses immutable
 * official receipt snapshots. Neither button reruns resolve_stay_time_action.
 */
export function StayTimeProofActions({ transactionId, transactionNumber, result, doneText, onDone }: Props) {
  const [actionBusy, setActionBusy] = useState<'' | 'pdf' | 'print'>('');
  const [message, setMessage] = useState('');
  const [saved,setSaved]=useState<ConfirmationDocument|null>(null);
  const printKeys = useRef(new Map<string, string>());
  const ids = stayTimePaymentIds(result.paymentIds);
  const proofAvailable = result.charge > 0 && ids.length === result.paymentIds.length
    && ids.length >= 1 && ids.length <= 2;
  async function downloadPdf() {
    if (!proofAvailable || actionBusy) return;
    setActionBusy('pdf'); setMessage(''); setSaved(null);
    try {
      const { downloadStayTimeMiniPdf } = await import('@/lib/stay-time-mini-pdf');
      const doc=await downloadStayTimeMiniPdf({
        transactionId, transactionNumber,
        paymentIds: ids,
        kind: result.kind,
        newDeadline: result.newDeadline,
        previousDeadline: result.previousDeadline,
        billedHours: result.billedHours,
        extendPackage: result.extendPackage,
        chargeTotal: result.charge,
      });
      setSaved(doc);
      setMessage('PDF A5 sudah disiapkan. Periksa folder unduhan.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'PDF A5 belum berhasil diunduh.');
    } finally {
      setActionBusy('');
    }
  }

  async function printReceipt() {
    if (!proofAvailable || actionBusy) return;
    setActionBusy('print'); setMessage('');
    try {
      const route = await printStayTimeReceipts(ids, printKeys.current, {
        kind: result.kind,
        newDeadline: result.newDeadline,
        chargeTotal: result.charge,
        paymentCount: ids.length,
        billedHours: result.billedHours,
        previousDeadline: result.previousDeadline,
        extendPackage: result.extendPackage,
      });
      setMessage(route === 'physical' ? 'Unduhan paket resmi dimulai. Pastikan Pendamping POS58 aktif; periksa hasil fisik printer. Jangan klik ulang jika hasil belum pasti.' : route === 'preview' ? 'Paket pratinjau diserahkan. Tidak ada cetak fisik.' : 'Dialog cetak struk 58 mm sudah dibuka. Periksa hasil fisik printer.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Struk resmi belum siap dicetak.');
    } finally {
      setActionBusy('');
    }
  }

  return <div className="co-proof-area">
    {proofAvailable ? <div className="co-proof-buttons">
      <Button type="button" variant="outline" disabled={Boolean(actionBusy)} onClick={() => void downloadPdf()}>
        <FileText className="size-5"/>{actionBusy === 'pdf' ? 'Mengunduh…' : 'Unduh PDF A5'}
      </Button>
      <Button type="button" variant="outline" disabled={Boolean(actionBusy)} onClick={() => void printReceipt()}>
        <Printer className="size-5"/>{actionBusy === 'print' ? 'Menyiapkan…' : 'Cetak Struk 58 mm'}
      </Button>
    </div> : <p className="co-proof-info">Tidak ada pembayaran tambahan baru sehingga struk baru tidak diterbitkan.</p>}
    {proofAvailable&&<SupplementalProofWhatsApp proof={{transactionId,transactionNumber,paymentIds:ids,kind:result.kind,chargeTotal:result.charge}} saved={saved} disabled={Boolean(actionBusy)}/>}
    {message && <p className="co-proof-info" role="status">{message}</p>}
    <div className="cib-actions cib-actions-single">
      <Button type="button" className="cib-digital" disabled={Boolean(actionBusy)} onClick={onDone}>{doneText}</Button>
    </div>
  </div>;
}
