import { useEffect, useMemo, useRef, useState } from 'react';
import { usePeran } from './peran';
import { featureFlags } from './feature-flags';
import { loadCheckInSuccess, loadPaymentConfirmation, revalidatePaymentConfirmation } from './payment-confirmation-data';
import { CLOSED_CONFIRMATION, createPaymentConfirmationActions, type ConfirmationState } from './payment-confirmation-actions';
import { renderConfirmationTemplate } from './whatsapp-confirmation-template';
import { openWhatsApp } from './whatsapp';
import { reserveConfirmationWhatsAppWindow } from './payment-confirmation-whatsapp';
import { openReceiptPrintWindow, receiptPaymentIds, printReceiptBatch } from './receipt-print';
import { openPos58OfficialPreview, openPos58OfficialPrint, selectPos58Inbox } from './pos58-official-download';
import { supabase } from '@/integrations/supabase/client';
import { readReservationGuestRequest } from "./reservation-offers";
import { canUseConfirmationPdf } from './payment-confirmation-access';

/** Headless API for Booking success and Detail Transaksi; Stage B owns all buttons/dialogs. */
export function usePaymentConfirmation() {
  const [state, setState] = useState<ConfirmationState>(CLOSED_CONFIRMATION);
  const { siap, masuk, posisiKode, training } = usePeran();
  const active = useRef(false);
  active.current = siap && masuk && ['owner', 'supervisor', 'receptionist'].includes(posisiKode ?? '');
  const pdfAccess = useRef(false);
  pdfAccess.current = canUseConfirmationPdf(siap, masuk, posisiKode, training.status);
  const keys = useRef(new Map<string, string>());
  const printing = useRef(false);
  const actions = useMemo(() => createPaymentConfirmationActions({
    changed: setState,
    refreshCheckIn: (id, number) => loadCheckInSuccess(id, number, supabase),
    load: async (id) => {
      if (!pdfAccess.current) throw new Error('Akses PDF belum siap atau ditolak (termasuk Training).');
      return loadPaymentConfirmation(id, supabase);
    },
    revalidate: async (data) => {
      if (!pdfAccess.current || !active.current) throw new Error('Akses Bukti Digital berubah atau ditolak.');
      await revalidatePaymentConfirmation(data, supabase);
      if (!pdfAccess.current || !active.current) throw new Error('Sesi berubah; unduhan dibatalkan.');
    },
    download: async (data, forceSummary) => {
      const [{ generatePaymentConfirmationPdf, downloadConfirmationBytes }, { loadConfirmationPdfAssets }] = await Promise.all([
        import('./payment-confirmation-pdf'), import('./payment-confirmation-assets'),
      ]);
      const { logoPng, fontBytes } = await loadConfirmationPdfAssets();
      const guestRequest = data.origin !== "WALK_IN" && !forceSummary ? await readReservationGuestRequest({ _transaction_id: data.transactionId }) : null;
      const bytes = await generatePaymentConfirmationPdf({ ...data, guestRequest }, logoPng, fontBytes, forceSummary);
      if (!active.current) throw new Error('Sesi berubah; unduhan dibatalkan.');
      return () => downloadConfirmationBytes(bytes, data, forceSummary);
    },
    downloadPayment: async (data,paymentId) => {
      const {receiptGroupsForPayments}=await import('./pos58-official-download');
      const selected=typeof paymentId==='string'?[paymentId]:paymentId;
      const groups=await receiptGroupsForPayments(selected);
      if(groups.length!==1 || selected.length!==groups[0]!.paymentIds.length || selected.some(id=>!groups[0]!.paymentIds.includes(id)))throw Error('Kelompok pembayaran berubah. Muat ulang Detail Transaksi.');
      const [{generateHistoricalPaymentPdf,saveHistoricalPaymentPdf},{loadConfirmationPdfAssets}]=await Promise.all([
        import('./payment-history-proof'),import('./payment-confirmation-assets'),
      ]);
      const bytes=await generateHistoricalPaymentPdf(data,paymentId,await loadConfirmationPdfAssets());
      if(!active.current||!pdfAccess.current)throw Error('Akses berubah; unduhan dibatalkan.');
      return ()=>saveHistoricalPaymentPdf(bytes,data,paymentId);
    },
    reserveWhatsApp: reserveConfirmationWhatsAppWindow,
    openPreparedWhatsApp: (phone,message) => {
      if (!pdfAccess.current || !active.current) throw Error('Akses Bukti Digital berubah atau ditolak.');
      openWhatsApp(phone,message);
    },
    bookingMessage: async (document) => {
      if (!pdfAccess.current || document.transactionStatus !== 'booking') throw new Error('Konfirmasi Booking tidak tersedia.');
      const response = await supabase.rpc('read_active_whatsapp_template', { _kind: 'KONFIRMASI_BOOKING' });
      const template = response.data?.[0];
      if (response.error || !template?.body || !Number.isSafeInteger(template.revision) || template.revision <= 0) throw new Error('Template Konfirmasi Booking belum aktif.');
      const message = renderConfirmationTemplate('KONFIRMASI_BOOKING', template.body, document);
      const fresh = await supabase.rpc('read_active_whatsapp_template', { _kind: 'KONFIRMASI_BOOKING' });
      if (!pdfAccess.current || fresh.error || fresh.data?.[0]?.revision !== template.revision || fresh.data?.[0]?.body !== template.body) throw new Error('Template resmi berubah. Coba lagi.');
      return message;
    },
    thermalEnabled: () => featureFlags.receipt58mm,
    print: async (number) => {
      if (!active.current) throw new Error('Akses belum siap atau ditolak.');
      if (printing.current) throw new Error('Cetak struk sedang diproses.');
      printing.current = true;
      let popup: Window | null = null;
      try {
        if (import.meta.env['VITE_POS58_OFFICIAL_PHYSICAL_ENABLED'] === 'true') {
          const folder = await selectPos58Inbox();
          if (!active.current) throw new Error('Sesi berubah; cetak dibatalkan.');
          const ids = await receiptPaymentIds(number);
          if (!active.current) throw new Error('Sesi berubah; cetak dibatalkan.');
          await openPos58OfficialPrint(ids, folder);
          return;
        }
        if (import.meta.env['VITE_POS58_OFFICIAL_PREVIEW_ENABLED'] === 'true') {
          const folder = await selectPos58Inbox();
          const ids = await receiptPaymentIds(number);
          if (!active.current) throw new Error('Sesi berubah; unduhan dibatalkan.');
          await openPos58OfficialPreview(ids, folder);
          return;
        }
        popup = openReceiptPrintWindow(); // Synchronous user gesture, existing engine/guards/copy semantics.
        const ids = await receiptPaymentIds(number);
        await printReceiptBatch(ids, popup, keys.current);
      } catch (error) {
        if (popup && !popup.closed) popup.close();
        throw error;
      } finally { printing.current = false; }
    },
  }), []);
  useEffect(() => {
    if (!siap || !masuk || !active.current) actions.clear();
    return () => { actions.clear(); keys.current.clear(); };
  }, [siap, masuk, posisiKode, actions]);
  useEffect(() => {
    if (!pdfAccess.current) actions.clear();
  }, [siap, masuk, posisiKode, training.status, actions]);
  const { downloadJpg: _removedJpg, ...pdfActions } = actions;
  return { state, ...pdfActions, pdfAvailable: pdfAccess.current, thermalAvailable: featureFlags.receipt58mm };
}
