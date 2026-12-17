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

const A5_WIDTH = 148 * 72 / 25.4;
const A5_HEIGHT = 210 * 72 / 25.4;
const sy = 210/148;
const fontScale = 1.35;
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

  // Read the committed action; do not infer a previous deadline or billed hours from the present stay.
  const action=await supabase.from('stay_time_actions').select('transaction_id,kind,deadline_before,deadline_after,hours_billed,created_at,charge_amount,payment_ids').eq('charge_event_id',history[0]!.chargeEventId!).single();
  const a=action.data;
  if(action.error||!a||a.transaction_id!==input.transactionId||a.kind!==input.kind||a.charge_amount!==input.chargeTotal||JSON.stringify([...stayTimePaymentIds(a.payment_ids)].sort())!==JSON.stringify([...input.paymentIds].sort()))throw Error('Riwayat Overtime/Extend tidak cocok dengan ledger.');
  const minutes=Math.max(0,Math.floor((Date.parse(input.kind==='extend'?a.deadline_after:a.created_at)-Date.parse(a.deadline_before))/60000));
  const {logoPng,fontBytes}=await loadConfirmationPdfAssets();
  const details:[string,string][]=input.kind==='extend'?[['Paket sebelumnya',document.package.name],['Paket tambahan',input.extendPackage??'-'],['Durasi tambahan',Math.floor(minutes/60)+' Jam '+minutes%60+' Menit'],['Season',document.season??'-']]:[['Durasi keterlambatan',minutes+' Menit'],['Toleransi','15 Menit'],['Overtime tertagih',a.hours_billed+' Jam'],['Tarif per jam',formatRupiah(50000)]];
  const bytes=await generateMasterSupplementPdf(document,{
    code:input.kind==='extend'?'ET':'OT',title:'BUKTI PEMBAYARAN '+input.kind.toUpperCase(),section:input.kind==='extend'?'Informasi Perpanjangan':'Informasi Overtime',
    details,times:[['Batas Check-out Sebelumnya',masterDateFromIso(a.deadline_before)],[input.kind==='extend'?'Batas Check-out Baru':'Waktu Perhitungan Overtime',masterDateFromIso(input.kind==='extend'?a.deadline_after:a.created_at)]],
    costs:[[input.kind==='extend'?'Extend'+(input.extendPackage?' - '+input.extendPackage:''):'Overtime ('+a.hours_billed+' x '+formatRupiah(50000)+')',input.chargeTotal]],history,chargeTotal:input.chargeTotal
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
