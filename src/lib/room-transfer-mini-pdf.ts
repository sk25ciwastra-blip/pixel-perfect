import { confirmationLogoSize, CONFIRMATION_EMAIL, CONFIRMATION_RESERVATION_WHATSAPP, CONFIRMATION_WHATSAPP_LABEL, CONFIRMATION_FEEDBACK_LABEL } from './payment-confirmation-pdf';
import { paymentProofFilename } from './payment-confirmation-filename';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { supabase } from '@/integrations/supabase/client';
import { loadPaymentConfirmation, revalidatePaymentConfirmation } from './payment-confirmation-data';
import { loadConfirmationPdfAssets } from './payment-confirmation-assets';
import { extraGuestPaymentIds } from './extra-guest-receipt';
import { selectSupplementalPayments } from './supplemental-payment-proof';

export type RoomTransferMiniPdfInput = {
  transactionId: string;
  transactionNumber: string;
  paymentIds: string[];
  roomTransferId: string;
  chargeTotal: number;
};

const A5_WIDTH = 148 * 72 / 25.4;
const A5_HEIGHT = 210 * 72 / 25.4;
const sy = 210/148;
const fontScale = 1.35;
const formatRupiah = (amount: number) => new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
}).format(amount);

/** One A5 payment proof for a committed room transfer, including split tender. */
export async function downloadRoomTransferMiniPdf(input: RoomTransferMiniPdfInput): {
  if (!input.roomTransferId || extraGuestPaymentIds(input.paymentIds).length!==input.paymentIds.length) throw Error('Referensi Pindah Kamar belum lengkap.');
  const document=await loadPaymentConfirmation(input.transactionId,supabase);
  const history=selectSupplementalPayments(document,{...input,kind:'room_transfer'});
  const event=await supabase.from('room_transfer_events').select('id,transaction_id,transaction_number,source_room_id,target_room_id,administration_fee,price_difference,charge_amount,charge_event_id,payment_ids').eq('id',input.roomTransferId).single();
  const e=event.data;
  if(event.error||!e||e.transaction_id!==input.transactionId||e.transaction_number!==input.transactionNumber||
    e.charge_event_id!==history[0]?.chargeEventId||Number(e.charge_amount)!==input.chargeTotal||
    Number(e.administration_fee)+Number(e.price_difference)!==input.chargeTotal||
    JSON.stringify([...extraGuestPaymentIds(e.payment_ids)].sort())!==JSON.stringify([...input.paymentIds].sort()))
      throw Error('Riwayat Pindah Kamar tidak cocok dengan pembayaran resmi.');
  const rooms=await supabase.from('rooms').select('id,room_number').in('id',[e.source_room_id,e.target_room_id]);
  const source=rooms.data?.find(r=>r.id===e.source_room_id),target=rooms.data?.find(r=>r.id===e.target_room_id);
  if(rooms.error||!source||!target)throw Error('Kamar asal dan tujuan belum dapat diverifikasi.');
  const { logoPng, fontBytes } = await loadConfirmationPdfAssets();
  const pdf = await PDFDocument.create();
  pdf.setTitle('Bukti Pembayaran Pindah Kamar');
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
  page.drawImage(image, { x, y: A5_HEIGHT - 18 - logoSize.height, ...logoSize });
  const idX=right-168;
  page.drawRectangle({x:idX,y:A5_HEIGHT-64,width:168,height:40,color:paper,borderColor:line,borderWidth:.7});
  page.drawText('ID TRANSAKSI',{x:idX+9,y:A5_HEIGHT-39,size:9,font:regular,color:muted});
  page.drawText(document.transactionNumber,{x:idX+9,y:A5_HEIGHT-54,size:11,font:bold,color:ink});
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
    page.drawText(label, { x:x+8, y: y*sy, size: labelSize*fontScale, font: emphasize ? bold : regular, color: emphasize ? navy : muted });
    page.drawText(value, { x: right - 8 - (emphasize ? bold : regular).widthOfTextAtSize(value, size*fontScale),
      y: (y - (emphasize ? 0.6 : 0))*sy, size: size*fontScale, font: emphasize ? bold : regular, color: emphasize ? navy : ink });
  };
  const rule = (y: number) => page.drawLine({ start: { x, y: y*sy }, end: { x: right, y: y*sy }, thickness: 0.7, color: line });

  center('BUKTI PEMBAYARAN PINDAH KAMAR', 350, 11, true, navy);
  page.drawRectangle({x,y:252*sy,width:usable,height:82*sy,color:paper,borderColor:line,borderWidth:.7});
  page.drawRectangle({x,y:315*sy,width:usable,height:19*sy,color:rgb(.94,.96,.98),borderColor:line,borderWidth:.7});
  page.drawText('Informasi Tamu',{x:x+9,y:321*sy,size:11.5,font:bold,color:accent});
  pair('Kamar tujuan', target.room_number, 300);
  const guestName = document.guest.name.replace(/[\r\n\t]+/g, ' ').trim();
  const nameSize = fit(guestName, usable-16, 10.5, true);
  page.drawText('Nama tamu', { x:x+8, y: 279*sy, size: 8.2*fontScale, font: regular, color: muted });
  page.drawText(guestName, { x:x+8, y: 264*sy, size: nameSize*fontScale, font: bold, color: ink });
  page.drawRectangle({x,y:128*sy,width:usable,height:118*sy,color:paper,borderColor:line,borderWidth:.7});
  page.drawRectangle({x,y:231*sy,width:usable,height:15*sy,color:rgb(.94,.96,.98),borderColor:line,borderWidth:.7});
  page.drawText('Detail Pembayaran',{x:x+9,y:235*sy,size:11.5,font:bold,color:accent});

  pair('Kamar asal',source.room_number,220);
  pair('Kamar tujuan',target.room_number,207);
  pair('Biaya administrasi',formatRupiah(Number(e.administration_fee)),194);
  pair('Selisih tarif',formatRupiah(Number(e.price_difference)),181);
  const dates=[...new Set(history.map(p=>p.date))];
  pair(dates.length===1?'Waktu pembayaran':'Pembayaran terakhir',history[history.length-1]!.date,168);
  rule(161);
  history.forEach((payment,index)=>{
    pair(payment.method.toUpperCase(),formatRupiah(payment.amount),151-index*12);
  });
  rule(128);

  const staff=history.map(h=> (history.length>1?h.method.toUpperCase()+': ':'')+(h.servedBy??'Belum tersedia')).join(' / ');
  const served='Dilayani oleh: '+staff;
  center(served, 117, fit(served,usable,8.4),false,muted);
  page.drawRectangle({x,y:67*sy,width:usable,height:40*sy,color:rgb(.94,.96,.98),borderColor:line,borderWidth:.7});
  page.drawText('Total Pembayaran',{x:x+10,y:95*sy,size:11,font:bold,color:accent});
  page.drawText(formatRupiah(input.chargeTotal),{x:x+10,y:77*sy,size:22,font:bold,color:accent});
  page.drawText('LUNAS',{x:right-57,y:84*sy,size:12,font:bold,color:rgb(.08,.40,.22)});
  center('Bukan total pembayaran kamar.', 59, 7.4, false, muted);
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
  anchor.download = paymentProofFilename(document, 'PINDAHKAMAR', 'pdf', input.paymentIds);
  globalThis.document.body.appendChild(anchor);
  try { anchor.click(); } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return document;
}
