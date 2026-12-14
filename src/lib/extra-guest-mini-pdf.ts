import { confirmationLogoSize, CONFIRMATION_EMAIL, CONFIRMATION_RESERVATION_WHATSAPP, CONFIRMATION_WHATSAPP_LABEL, CONFIRMATION_FEEDBACK_LABEL } from './payment-confirmation-pdf';
import { paymentProofFilename } from './payment-confirmation-filename';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { supabase } from '@/integrations/supabase/client';
import { loadPaymentConfirmation, revalidatePaymentConfirmation } from './payment-confirmation-data';
import { loadConfirmationPdfAssets } from './payment-confirmation-assets';
import { extraGuestPaymentIds } from './extra-guest-receipt';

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
export async function downloadExtraGuestMiniPdf(input: ExtraGuestMiniPdfInput): Promise<void> {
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

  const { logoPng, fontBytes } = await loadConfirmationPdfAssets();
  const pdf = await PDFDocument.create();
  pdf.setTitle('Bukti Pembayaran Tamu Tambahan');
  pdf.setAuthor(document.business.name);
  pdf.setSubject('Bukti pembayaran tambahan; bukan pembayaran seluruh kamar');
  // Keep the official mini-document downloadable when a public TTF is
  // unavailable on a CDN/PWA. The logged-in ledger recheck remains unchanged.
  if (fontBytes) pdf.registerFontkit(fontkit);
  const [regular, bold] = fontBytes
    ? await Promise.all([
        pdf.embedFont(fontBytes.regular, { subset: true }),
        pdf.embedFont(fontBytes.bold, { subset: true }),
      ])
    : await Promise.all([
        pdf.embedFont(StandardFonts.Helvetica),
        pdf.embedFont(StandardFonts.HelveticaBold),
      ]);
  const image = await pdf.embedPng(logoPng);
  const page = pdf.addPage([A5_WIDTH, A5_HEIGHT]);
  const paper = rgb(1, 1, 1);
  const ink = rgb(0.10, 0.10, 0.10);
  const navy = rgb(0.08, 0.08, 0.08);
  const muted = rgb(0.35, 0.35, 0.35);
  const accent = rgb(1/255, 142/255, 253/255);
  const line = rgb(0.84, 0.84, 0.84);
  const x = 28;
  const right = A5_WIDTH - 28;
  const usable = right - x;
  page.drawRectangle({ x: 0, y: 0, width: A5_WIDTH, height: A5_HEIGHT, color: paper });
  page.drawRectangle({ x: 0, y: A5_HEIGHT - 2, width: A5_WIDTH, height: 2, color: accent });

  // Preserve the exact official logo used by the existing payment PDF.
  const logoSize = confirmationLogoSize(image);
  page.drawImage(image, { x: (A5_WIDTH - logoSize.width) / 2, y: A5_HEIGHT - 13 - logoSize.height, ...logoSize });
  const center = (value: string, y: number, size: number, isBold = false, color = ink) => {
    const font = isBold ? bold : regular;
    const width = font.widthOfTextAtSize(value, size*fontScale);
    if (width > usable) throw new Error('Teks dokumen terlalu panjang untuk format A5.');
    page.drawText(value, { x: (A5_WIDTH - width) / 2, y: y*sy, size: size*fontScale, font, color });
  };
  const fit = (value: string, maxWidth: number, start = 9, isBold = false) => {
    const font = isBold ? bold : regular;
    let size = start;
    while (size > 6.6 && font.widthOfTextAtSize(value, size*fontScale) > maxWidth) size -= 0.25;
    if (font.widthOfTextAtSize(value, size*fontScale) > maxWidth) {
      throw new Error('Teks dokumen terlalu panjang untuk format A5.');
    }
    return size;
  };
  const pair = (label: string, value: string, y: number, emphasize = false) => {
    const size = fit(value, usable * 0.54, emphasize ? 14 : 8.8, emphasize);
    const labelSize=fit(label,usable*.44,emphasize?9.1:8.4,emphasize);
    page.drawText(label, { x, y: y*sy, size: labelSize*fontScale, font: emphasize ? bold : regular, color: emphasize ? navy : muted });
    page.drawText(value, { x: right - (emphasize ? bold : regular).widthOfTextAtSize(value, size*fontScale),
      y: (y - (emphasize ? 0.6 : 0))*sy, size: size*fontScale, font: emphasize ? bold : regular, color: emphasize ? navy : ink });
  };
  const rule = (y: number) => page.drawLine({ start: { x, y: y*sy }, end: { x: right, y: y*sy }, thickness: 0.7, color: line });

  center('BUKTI PEMBAYARAN TAMU TAMBAHAN', 350, 11, true, navy);
  rule(334);
  pair('ID Transaksi', document.transactionNumber, 318);
  pair('Kamar', document.room.number + ' / ' + document.room.type, 300);
  const guestName = document.guest.name.replace(/[\r\n\t]+/g, ' ').trim();
  const nameSize = fit(guestName, usable, 10.5, true);
  page.drawText('Nama tamu', { x, y: 279*sy, size: 8.2*fontScale, font: regular, color: muted });
  page.drawText(guestName, { x, y: 264*sy, size: nameSize*fontScale, font: bold, color: ink });
  rule(252);

  const before=input.currentGuestCount-input.addedCount;
  const billable=Math.max(input.currentGuestCount-2,0)-Math.max(before-2,0);
  pair('Tamu sebelumnya',before+' orang',239);
  pair('Tamu ditambahkan','+'+input.addedCount+' orang',224);
  pair('Total tamu sekarang',input.currentGuestCount+' orang',209);
  if(billable>0 && Number.isSafeInteger(input.chargeTotal/billable))
    pair('Biaya tamu tambahan',billable+' x '+formatRupiah(input.chargeTotal/billable),194);
  const dates=[...new Set(history.map(p=>p.date))];
  pair(dates.length===1?'Waktu pembayaran':'Pembayaran terakhir',history[history.length-1]!.date,179);
  rule(166);
  history.forEach((payment,index)=>{
    pair(payment.method.toUpperCase(),formatRupiah(payment.amount),153-index*14);
  });
  rule(135);
  pair('TOTAL DITERIMA', formatRupiah(input.chargeTotal), 116, true);

  center('PEMBAYARAN TAMBAHAN BERHASIL', 93, 8.4, true, navy);
  center('Hanya biaya tamu yang baru ditambahkan.', 78, 7.8, false, muted);
  center('Bukan total pembayaran kamar.', 67, 7.8, false, muted);
  rule(56);
  const contact = [document.business.address, document.business.city].filter(Boolean).join(', ');
  if (contact) center(contact, 47, fit(contact, usable, 7.8), false, muted);
  center(CONFIRMATION_WHATSAPP_LABEL + ': ' + CONFIRMATION_RESERVATION_WHATSAPP, 35, fit(CONFIRMATION_WHATSAPP_LABEL + ': ' + CONFIRMATION_RESERVATION_WHATSAPP, usable, 7.6), false, muted);
  center(CONFIRMATION_FEEDBACK_LABEL + ': ' + CONFIRMATION_EMAIL, 24, 7.6, false, muted);
  const ref = input.paymentIds.map(id => id.slice(-8).toUpperCase()).join(' / ');
  center('Ref. Pembayaran ' + ref, 12, fit('Ref. Pembayaran ' + ref, usable, 6.8), false, muted);
  const bytes = await pdf.save();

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
}
