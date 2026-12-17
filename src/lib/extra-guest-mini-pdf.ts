import { generateMasterSupplementPdf, masterDateFromIso } from './payment-proof-master-a5';
import { confirmationStayDisplayTimes } from './payment-confirmation';
import { paymentProofFilename } from './payment-confirmation-filename';
import { supabase } from '@/integrations/supabase/client';
import { loadPaymentConfirmation, revalidatePaymentConfirmation } from './payment-confirmation-data';
import { loadConfirmationPdfAssets } from './payment-confirmation-assets';
import { extraGuestPaymentIds } from './extra-guest-receipt';
import { selectSupplementalPayments } from './supplemental-payment-proof';

export type ExtraGuestMiniPdfInput = {
  transactionId: string;
  transactionNumber: string;
  paymentIds: string[];
  addedCount: number;
  currentGuestCount: number;
  chargeTotal: number;
};

const A5_WIDTH = 148 * 72 / 25.4;
const A5_HEIGHT = 210 * 72 / 25.4;
const sy = 210/148;
const fontScale = 1.35;
const formatRupiah = (amount: number) => new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
}).format(amount);

/**
 * One-page A5 supplement for the newly added guests only.
 * This reuses the EXISTING authorized full-ledger read + role check and
 * revalidation but downloads a separate compact document. It performs no
 * receipt issuance, printing, storage writes or financial mutations.
 */
export async function downloadExtraGuestMiniPdf(input: ExtraGuestMiniPdfInput) {
  if (!input.transactionId || !input.transactionNumber ||
      extraGuestPaymentIds(input.paymentIds).length !== input.paymentIds.length ||
      !input.paymentIds.length || !Number.isSafeInteger(input.chargeTotal) || input.chargeTotal <= 0 ||
      !Number.isSafeInteger(input.addedCount) || input.addedCount < 1 ||
      !Number.isSafeInteger(input.currentGuestCount) || input.currentGuestCount < input.addedCount) {
    throw new Error('Data Bukti Tambah Tamu belum lengkap.');
  }
  // Reject stale/inaccessible ledgers; these are the exact same access checks
  // as the full-size official Payment Confirmation download.
  const document = await loadPaymentConfirmation(input.transactionId, supabase);
  if (document.transactionNumber !== input.transactionNumber ||
      document.guests.total < input.currentGuestCount) {
    throw new Error('Transaksi atau jumlah tamu telah berubah; periksa Detail Transaksi.');
  }
  selectSupplementalPayments(document, {...input,kind:'extra_guest'});
  const history = input.paymentIds.map(id => {
    const entry = document.history.find(item => item.id === id && item.type === 'payment');
    if (!entry || entry.chargeKind !== 'extra_guest' || !entry.chargeEventId || !Number.isSafeInteger(entry.amount) || entry.amount <= 0) {
      throw new Error('Referensi pembayaran Tambah Tamu tidak ditemukan pada ledger resmi.');
    }
    return entry;
  });
  const paymentTotal = history.reduce((sum, item) => sum + item.amount, 0);
  if (paymentTotal !== input.chargeTotal || new Set(history.map(h => h.chargeEventId)).size !== 1) {
    throw new Error('Nominal pembayaran tambahan tidak cocok dengan ledger resmi.');
  }

  const before=input.currentGuestCount-input.addedCount;
  const billable=Math.max(input.currentGuestCount-2,0)-Math.max(before-2,0);
  const times=confirmationStayDisplayTimes(document.times);
  const {logoPng,fontBytes}=await loadConfirmationPdfAssets();
  const bytes=await generateMasterSupplementPdf(document,{
    code:'EG',title:'BUKTI PEMBAYARAN TAMU TAMBAHAN',section:'Informasi Tamu Tambahan',
    details:[['Jumlah tamu sebelumnya',before+' Orang'],['Tamu tambahan',input.addedCount+' Orang'],['Jumlah tamu sekarang',input.currentGuestCount+' Orang'],['Tarif per orang',billable>0?formatRupiah(input.chargeTotal/billable):'-']],
    times:[['Check-in',times.checkIn],[times.actualCheckOut?'Check-out Aktual':'Batas Check-out',times.checkOut]],
    costs:[['Tamu Tambahan'+(billable>0?' ('+billable+' x '+formatRupiah(input.chargeTotal/billable)+')':''),input.chargeTotal]],history,chargeTotal:input.chargeTotal
  },logoPng,fontBytes);

  // Final ledger/identity/access verification after rendering, before download.
  await revalidatePaymentConfirmation(document, supabase);
  const blob = new Blob([new Uint8Array(bytes).buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = globalThis.document.createElement('a');
  anchor.href = url;
  anchor.download = paymentProofFilename(document, 'EG', 'pdf', input.paymentIds);
  globalThis.document.body.appendChild(anchor);
  try { anchor.click(); } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return document;
}
