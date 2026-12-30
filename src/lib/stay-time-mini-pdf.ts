import { recordedOvertimeBreakdown, recordedSeasonCode, seasonLabel } from './year-end-pricing';
import { generateMasterSupplementPdf, masterDateFromIso } from './payment-proof-master-a5';
import { confirmationStayDisplayTimes } from './payment-confirmation';
import { paymentProofFilename } from './payment-confirmation-filename';
import { supabase } from '@/integrations/supabase/client';
import { loadPaymentConfirmation, revalidatePaymentConfirmation } from './payment-confirmation-data';
import { loadConfirmationPdfAssets } from './payment-confirmation-assets';
import { stayTimePaymentIds } from './stay-time-receipt';
import { selectSupplementalPayments } from './supplemental-payment-proof';

export type StayTimeMiniPdfInput = {
  transactionId: string;
  transactionNumber: string;
  paymentIds: string[];
  kind: 'overtime' | 'extend';
  newDeadline: string;
  previousDeadline?: string | undefined;
  billedHours?: number | undefined;
  extendPackage?: string | undefined;
  chargeTotal: number;
};

const formatRupiah = (amount: number) => new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
}).format(amount);

/** One-page A5 receipt for the NEW Overtime/Extend settlement only.
 * Uses existing authenticated Frontdesk/Owner and full-ledger digest checks.
 * This read-only renderer never recharges, issues or stores a receipt. */
export async function downloadStayTimeMiniPdf(input: StayTimeMiniPdfInput) {
  if (!input.transactionId || !input.transactionNumber ||
      stayTimePaymentIds(input.paymentIds).length !== input.paymentIds.length ||
      !input.paymentIds.length || input.paymentIds.length > 2 ||
      (input.kind !== 'overtime' && input.kind !== 'extend') ||
      !Number.isSafeInteger(input.chargeTotal) || input.chargeTotal <= 0 ||
      !input.newDeadline || !Number.isFinite(Date.parse(input.newDeadline))) {
    throw new Error('Data Bukti Overtime/Extend belum lengkap.');
  }
  // Reject stale/inaccessible ledgers; these are the exact same access checks
  // as the full-size official Payment Confirmation download.
  const document = await loadPaymentConfirmation(input.transactionId, supabase);
  if (document.transactionNumber !== input.transactionNumber) {
    throw new Error('ID transaksi berubah; periksa Detail Transaksi.');
  }
  selectSupplementalPayments(document,input);
  const history = input.paymentIds.map(id => {
    const entry = document.history.find(item => item.id === id && item.type === 'payment');
    if (!entry || entry.chargeKind !== input.kind || !entry.chargeEventId || !Number.isSafeInteger(entry.amount) || entry.amount <= 0) {
      throw new Error('Pembayaran Overtime/Extend tidak ditemukan pada ledger resmi.');
    }
    return entry;
  });
  const paymentTotal = history.reduce((sum, item) => sum + item.amount, 0);
  if (paymentTotal !== input.chargeTotal || new Set(history.map(h => h.chargeEventId)).size !== 1) {
    throw new Error('Biaya Overtime/Extend tidak cocok dengan ledger pembayaran resmi.');
  }

  // The internal stay_time_actions table is private; use only the successful
  // action response and the already authorized, charge-linked ledger projection.
  const previous=input.kind==='overtime'?input.newDeadline:input.previousDeadline;
  const previousValid=Boolean(previous&&Number.isFinite(Date.parse(previous))&&
    (input.kind==='overtime'||Date.parse(previous!)<Date.parse(input.newDeadline)));
  const eventAt=history[0]?.chargeEventAt;
  const eventValid=Boolean(eventAt&&Number.isFinite(Date.parse(eventAt)));
  const minutes=previousValid&&(input.kind==='extend'||eventValid)
    ?Math.max(0,Math.floor((Date.parse(input.kind==='extend'?input.newDeadline:eventAt!)-Date.parse(previous!))/60000)):null;
  const breakdown=input.kind==='overtime'?recordedOvertimeBreakdown(input.chargeTotal,input.billedHours):null;
  const hours=breakdown?.hours??null;
  if(input.kind==='overtime'&&input.billedHours!==undefined&&!breakdown)throw Error('Jam Overtime tidak cocok dengan pembayaran tercatat.');
  const {logoPng,fontBytes}=await loadConfirmationPdfAssets();
  const details:[string,string][]=input.kind==='extend'?[['Paket sebelumnya',document.package.name],['Paket tambahan',input.extendPackage??'-'],['Durasi tambahan',minutes===null?'-':Math.floor(minutes/60)+' Jam '+minutes%60+' Menit'],['Season',seasonLabel(recordedSeasonCode({mode:document.season==='Weekday'?'weekday':document.season==='Weekend'?'weekend':null,start:previous,recordedAt:eventAt,packageName:input.extendPackage,roomType:document.room.type,basePrice:paymentTotal}))??'-']]:[['Durasi keterlambatan',minutes===null?'-':minutes+' Menit'],['Toleransi','15 Menit'],['Overtime tertagih',hours===null?'-':hours+' Jam'],['Tarif per jam',breakdown?formatRupiah(breakdown.hourlyRate):'-']];
  const bytes=await generateMasterSupplementPdf(document,{
    code:input.kind==='extend'?'ET':'OT',title:'BUKTI PEMBAYARAN '+input.kind.toUpperCase(),section:input.kind==='extend'?'Informasi Perpanjangan':'Informasi Overtime',
    details,times:[['Batas Check-out Sebelumnya',previousValid?masterDateFromIso(previous!):'-'],[input.kind==='extend'?'Batas Check-out Baru':'Waktu Pencatatan Overtime',input.kind==='extend'?masterDateFromIso(input.newDeadline):eventValid?masterDateFromIso(eventAt!):history[history.length-1]!.date]],
    costs:[[input.kind==='extend'?'Extend'+(input.extendPackage?' - '+input.extendPackage:''):'Overtime'+(!breakdown?'':' ('+breakdown.hours+' x '+formatRupiah(breakdown.hourlyRate)+')'),input.chargeTotal]],history,chargeTotal:input.chargeTotal
  },logoPng,fontBytes);

  // Final ledger/identity/access verification after rendering, before download.
  await revalidatePaymentConfirmation(document, supabase);
  const blob = new Blob([new Uint8Array(bytes).buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = globalThis.document.createElement('a');
  anchor.href = url;
  anchor.download = paymentProofFilename(document, input.kind === 'overtime' ? 'OT' : 'ET', 'pdf', input.paymentIds);
  globalThis.document.body.appendChild(anchor);
  try { anchor.click(); } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return document;
}
