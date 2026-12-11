import { rpc } from '@/lib/data-live';
import { pos58GdiRoute, selectPos58Inbox, openPos58OfficialPrint, openPos58OfficialPreview } from '@/lib/pos58-official-download';
import { extraGuestPaymentIds } from '@/lib/extra-guest-receipt';
import {
  openReceiptPrintPreview,
  openReceiptPrintWindow,
  type ReceiptPrintData,
  type CompactStayTimePrint,
} from '@/lib/receipt-print';

/** Trusted result of resolve_stay_time_action. These are ONLY the newly
 * settled payments; never print previous rent/DP/refund charges. */
export function stayTimePaymentIds(input: unknown): string[] {
  return extraGuestPaymentIds(input);
}

async function ensureOfficialReceipt(paymentId: string): Promise<string> {
  const issued = await rpc('issue_payment_receipt', { _payment_id: paymentId });
  if (issued.error) throw new Error(issued.error.message);
  if (typeof issued.data !== 'string' || !issued.data) {
    throw new Error('ID struk resmi untuk Overtime/Extend tidak ditemukan.');
  }
  return issued.data;
}

/** Issuance is idempotent and must never redo the financial RPC. */
export async function issueStayTimeReceipts(ids: string[]): Promise<void> {
  if (!ids.length || ids.length > 2 || stayTimePaymentIds(ids).length !== ids.length) {
    throw new Error('Referensi pembayaran Overtime/Extend tidak lengkap.');
  }
  for (const id of ids) await ensureOfficialReceipt(id);
}

/** A deliberate user click opens the popup BEFORE network requests, avoiding
 * mobile popup blockers. One official snapshot and immutable print audit per
 * new payment. Browser print dialog is NOT proof of physical paper output. */
export async function printStayTimeReceipts(
  ids: string[],
  keys: Map<string, string>,
  summary: CompactStayTimePrint,
): Promise<'physical' | 'preview' | 'browser'> {
  if (!ids.length || ids.length > 2 || stayTimePaymentIds(ids).length !== ids.length ||
      !Number.isSafeInteger(summary.chargeTotal) || summary.chargeTotal <= 0 ||
      summary.paymentCount !== ids.length ||
      !['overtime', 'extend'].includes(summary.kind)) {
    throw new Error('Rincian struk Overtime/Extend tidak sah.');
  }
  const route = pos58GdiRoute();
  if (route) {
    const folder = await selectPos58Inbox();
    const expected = {kind:summary.kind, amount:summary.chargeTotal};
    if (route === 'physical') await openPos58OfficialPrint(ids, folder, expected);
    else await openPos58OfficialPreview(ids, folder, expected);
    return route;
  }
  const popup = openReceiptPrintWindow();
  try {
    const receipts: ReceiptPrintData[] = [];
    for (const id of ids) {
      const receiptId = await ensureOfficialReceipt(id);
      if (!keys.has(id)) keys.set(id, crypto.randomUUID());
      const requested = await rpc('request_receipt_print', {
        _receipt_id: receiptId,
        _idempotency_key: keys.get(id)!,
      });
      if (requested.error) throw new Error(requested.error.message);
      const snapshot = requested.data as ReceiptPrintData | null;
      if (!snapshot?.print_request_id || !snapshot.receipt_snapshot ||
          !snapshot.template_snapshot) throw new Error('Snapshot struk resmi tidak lengkap.');
      receipts.push(snapshot);
    }
    const sum = receipts.reduce((value, item) =>
      value + Number(item.receipt_snapshot?.current_payment?.amount ?? 0), 0);
    if (sum !== summary.chargeTotal ||
        receipts.some(item => item.receipt_snapshot?.current_payment?.charge_kind !== summary.kind)) {
      throw new Error('Nilai atau kategori struk tidak sesuai pembayaran Overtime/Extend.');
    }
    await openReceiptPrintPreview(receipts, popup, summary);
    const results = await Promise.all(receipts.map(receipt => rpc('record_receipt_print_result', {
      _print_request_id: receipt.print_request_id,
      _status: 'PRINT_DIALOG_OPENED',
    })));
    const failed = results.find(result => result.error)?.error;
    if (failed) throw new Error(failed.message);
    keys.clear();
    return 'browser';
  } catch (error) {
    if (!popup.closed) popup.close();
    throw error;
  }
}
