import { generateMasterSupplementPdf, masterDateFromIso } from './payment-proof-master-a5';
import { confirmationStayDisplayTimes } from './payment-confirmation';
import { paymentProofFilename } from './payment-confirmation-filename';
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

const formatRupiah = (amount: number) => new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
}).format(amount);

/** One A5 payment proof for a committed room transfer, including split tender. */
export async function downloadRoomTransferMiniPdf(input: RoomTransferMiniPdfInput) {
  if (!input.roomTransferId || extraGuestPaymentIds(input.paymentIds).length!==input.paymentIds.length) throw Error('Referensi Pindah Kamar belum lengkap.');
  const document=await loadPaymentConfirmation(input.transactionId,supabase);
  const history=selectSupplementalPayments(document,{...input,kind:'room_transfer'});
  const event=await supabase.from('room_transfer_events').select('id,transaction_id,transaction_number,source_room_id,target_room_id,administration_fee,price_difference,charge_amount,charge_event_id,payment_ids,source_group,target_group,transfer_status').eq('id',input.roomTransferId).single();
  const e=event.data;
  if(event.error||!e||e.transaction_id!==input.transactionId||e.transaction_number!==input.transactionNumber||
    e.charge_event_id!==history[0]?.chargeEventId||Number(e.charge_amount)!==input.chargeTotal||
    Number(e.administration_fee)+Number(e.price_difference)!==input.chargeTotal||
    JSON.stringify([...extraGuestPaymentIds(e.payment_ids)].sort())!==JSON.stringify([...input.paymentIds].sort()))
      throw Error('Riwayat Pindah Kamar tidak cocok dengan pembayaran resmi.');
  const rooms=await supabase.from('rooms').select('id,room_number,room_type_id').in('id',[e.source_room_id,e.target_room_id]);
  const source=rooms.data?.find(r=>r.id===e.source_room_id),target=rooms.data?.find(r=>r.id===e.target_room_id);
  if(rooms.error||!source||!target)throw Error('Kamar asal dan tujuan belum dapat diverifikasi.');
  const types=await supabase.from('room_types').select('id,name,pricing_group').in('id',[source.room_type_id,target.room_type_id]);
  const sourceType=types.data?.find(t=>t.id===source.room_type_id&&t.pricing_group===e.source_group);
  const targetType=types.data?.find(t=>t.id===target.room_type_id&&t.pricing_group===e.target_group);
  if(types.error||!sourceType||!targetType)throw Error('Tipe kamar asal dan tujuan belum dapat diverifikasi.');
  const {logoPng,fontBytes}=await loadConfirmationPdfAssets();
  const times=confirmationStayDisplayTimes(document.times);
  const bytes=await generateMasterSupplementPdf(document,{
    code:'PK',title:'BUKTI PEMBAYARAN PINDAH KAMAR',section:'Informasi Pindah Kamar',
    details:[['Kamar asal',source.room_number+' / '+sourceType.name],['Kamar tujuan',target.room_number+' / '+targetType.name],['Status saat pindah',e.transfer_status==='booking'?'Booking':'Check-in'],['Season',document.season??'-']],
    room:{number:target.room_number,type:targetType.name},
    times:[['Check-in',times.checkIn],[times.actualCheckOut?'Check-out Aktual':'Batas Check-out',times.checkOut]],
    costs:[['Biaya administrasi',Number(e.administration_fee)],['Selisih tarif kamar',Number(e.price_difference)]],history,chargeTotal:input.chargeTotal
  },logoPng,fontBytes);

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
