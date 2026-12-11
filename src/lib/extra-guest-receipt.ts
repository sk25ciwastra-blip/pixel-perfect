import { rpc } from '@/lib/data-live';
import { pos58GdiRoute, selectPos58Inbox, openPos58OfficialPrint, openPos58OfficialPreview } from '@/lib/pos58-official-download';
import {
  openReceiptPrintPreview,
  openReceiptPrintWindow,
  type ReceiptPrintData,
  type CompactExtraGuestPrint,
} from '@/lib/receipt-print';

/**
 * Only the payment IDs created by the successful add_extra_guests RPC may be
 * issued/printed here. Never re-run the financial RPC to recover a receipt.
 */
export function extraGuestPaymentIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return value.length <= 2 && value.every((item): item is string => typeof item === 'string' && uuid.test(item))
    && new Set(value).size === value.length ? value : [];
}

async function issueReceipt(paymentId: string): Promise<string> {
  const issued = await rpc('issue_payment_receipt', { _payment_id: paymentId });
  if (issued.error) throw new Error(issued.error.message);
  if (typeof issued.data !== 'string' || !issued.data) {
    throw new Error('Nomor struk resmi belum diterima dari server.');
  }
  return issued.data;
}

/** Issue one immutable official receipt per new payment. No print request here. */
export async function issueExtraGuestReceipts(paymentIds: string[]): Promise<void> {
  if (!paymentIds.length || paymentIds.length > 2) {
    throw new Error('Referensi pembayaran tambahan belum lengkap.');
  }
  for (const paymentId of paymentIds) await issueReceipt(paymentId);
}

/**
 * The operator explicitly clicks "Cetak Struk". Open the browser window
 * synchronously (popup-blocker safe), then request each official receipt's
 * print snapshot. The shared POS58 renderer owns the paper layout.
 * Browser print() does not confirm physical output or a dialog cancellation.
 */
export async function printExtraGuestReceipts(
  paymentIds: string[],
  keys: Map<string, string>,
  compact: CompactExtraGuestPrint,
): Promise<'physical' | 'preview' | 'browser'> {
  if (!paymentIds.length || paymentIds.length > 2 ||
      extraGuestPaymentIds(paymentIds).length !== paymentIds.length ||
      compact.paymentCount !== paymentIds.length ||
      !Number.isSafeInteger(compact.chargeTotal) || compact.chargeTotal <= 0) {
    throw new Error('Rincian pembayaran Tambah Tamu untuk dicetak belum valid.');
  }
  const route = pos58GdiRoute();
  if (route) {
    const folder = await selectPos58Inbox();
    const expected = {kind:'extra_guest' as const, amount:compact.chargeTotal};
    if (route === 'physical') await openPos58OfficialPrint(paymentIds, folder, expected);
    else await openPos58OfficialPreview(paymentIds, folder, expected);
    return route;
  }
  const popup = openReceiptPrintWindow();
  try {
    const receipts: ReceiptPrintData[] = [];
    for (const paymentId of paymentIds) {
      const receiptId = await issueReceipt(paymentId); // idempotent if already issued
      if (!keys.has(paymentId)) keys.set(paymentId, crypto.randomUUID());
      const result = await rpc('request_receipt_print', {
        _receipt_id: receiptId,
        _idempotency_key: keys.get(paymentId)!,
      });
      if (result.error) throw new Error(result.error.message);
      const data = result.data as ReceiptPrintData | null;
      if (!data?.print_request_id || !data.receipt_snapshot || !data.template_snapshot) {
        throw new Error('Snapshot struk resmi belum lengkap.');
      }
      receipts.push(data);
    }
    const paid = receipts.reduce((sum, receipt) => sum + Number(receipt.receipt_snapshot?.current_payment?.amount ?? 0), 0);
    if (paid !== compact.chargeTotal ||
        receipts.some(receipt => receipt.receipt_snapshot?.current_payment?.charge_kind !== 'extra_guest')) {
      throw new Error('Snapshot struk tidak cocok dengan pembayaran tamu tambahan.');
    }
    await openReceiptPrintPreview(receipts, popup, compact);
    const reports = await Promise.all(receipts.map(receipt => rpc('record_receipt_print_result', {
      _print_request_id: receipt.print_request_id,
      _status: 'PRINT_DIALOG_OPENED',
    })));
    const failure = reports.find(report => report.error)?.error;
    if (failure) throw new Error(failure.message);
    keys.clear();
    return 'browser';
  } catch (error) {
    if (!popup.closed) popup.close();
    throw error;
  }
}
