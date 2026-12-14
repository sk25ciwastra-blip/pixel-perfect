import { confirmationReceiptPresentation, type PaymentConfirmation } from './payment-confirmation';

/** Filename only: never changes payment data, renders or access decisions. */
export function confirmationDownloadFilename(
  data: PaymentConfirmation,
  extension: 'pdf' | 'jpg',
) {
  if (data.origin !== 'BOOKING' && data.origin !== 'WALK_IN') throw new Error('Jenis transaksi untuk nama bukti digital tidak dikenal.');
  const prefixes = {CHECKIN:'CHECKIN',BOOKING_FULL:'BOOKING-LUNAS',BOOKING_DP:'BOOKING-DP',
    BOOKING_SETTLEMENT:'BOOKING-PELUNASAN',BOOKING_PARTIAL:'BOOKING-SEBAGIAN',SUMMARY:'RINGKASAN'} as const;
  const prefix = prefixes[confirmationReceiptPresentation(data).kind];
  return paymentProofFilename(data,prefix,extension);
}

/** The original guest/WA/TRX convention, plus a payment reference for repeatable charges.
 * No full phone number or guessed identifiers are written into the filename. */
export function paymentProofFilename(data: Pick<PaymentConfirmation,'guest'|'transactionNumber'>,
  prefix: string, extension: 'pdf' | 'jpg' = 'pdf', paymentIds: readonly string[] = []) {
  if (!/^[A-Z]+(?:-[A-Z]+)*$/.test(prefix)) throw new Error('Jenis bukti digital tidak valid.');
  const refs = paymentIds.map(id=>{
    if(!/^[a-zA-Z0-9-]+$/.test(id))throw new Error('Referensi pembayaran tidak valid.');
    return id.replace(/-/g,'').slice(-12).toUpperCase();
  }).sort();
  if(refs.some(ref=>!ref)||new Set(refs).size!==refs.length)throw new Error('Referensi pembayaran belum unik.');
  const rawName = data.guest.name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const name = rawName.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/g, '');
  if (!name) throw new Error('Nama tamu tidak valid untuk bukti digital.');
  const phoneDigits = (data.guest.phone ?? '').replace(/\D/g, '');
  const suffix = phoneDigits.length >= 4 ? phoneDigits.slice(-4) : 'TANPAWA';
  const trx = data.transactionNumber.trim().toUpperCase();
  if (!/^BTRDTRX-[0-9]{6,}$/.test(trx)) throw new Error('Nomor transaksi tidak valid untuk bukti digital.');
  return `${prefix}-${name}-${suffix}-${trx}${refs.length ? '-'+refs.join('-') : ''}.${extension}`;
}
