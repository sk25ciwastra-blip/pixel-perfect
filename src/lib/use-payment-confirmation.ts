import { useEffect, useMemo, useRef, useState } from 'react';
import { usePeran } from './peran';
import { featureFlags } from './feature-flags';
import { loadCheckInSuccess, loadPaymentConfirmation } from './payment-confirmation-data';
import { CLOSED_CONFIRMATION, createPaymentConfirmationActions, type ConfirmationState } from './payment-confirmation-actions';
import { reserveConfirmationWhatsAppWindow } from './payment-confirmation-whatsapp';
import { openReceiptPrintWindow, receiptPaymentIds, printReceiptBatch } from './receipt-print';
import { openPos58OfficialPreview, selectPos58Inbox } from './pos58-official-download';
import { supabase } from '@/integrations/supabase/client';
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
    download: async (data) => {
      const { CONFIRMATION_LOGO, CONFIRMATION_FONTS, generatePaymentConfirmationPdf, downloadConfirmationBytes } = await import('./payment-confirmation-pdf');
      const response = await fetch(CONFIRMATION_LOGO, { credentials: 'same-origin' });
      if (!response.ok) throw new Error('Logo resmi PDF tidak tersedia.');
      const fontEntries = await Promise.all(Object.entries(CONFIRMATION_FONTS).map(async ([key, url]) => {
        const res = await fetch(url, { credentials: 'same-origin' });
        if (!res.ok) throw new Error('Font PDF tidak tersedia.');
        return [key, new Uint8Array(await res.arrayBuffer())] as const;
      }));
      const fonts = Object.fromEntries(fontEntries) as unknown as Parameters<typeof generatePaymentConfirmationPdf>[2];
      const bytes = await generatePaymentConfirmationPdf(data, new Uint8Array(await response.arrayBuffer()), fonts);
      if (!active.current) throw new Error('Sesi berubah; unduhan dibatalkan.');
      return () => downloadConfirmationBytes(bytes, data);
    },
    downloadJpg: async (data) => {
      const { CONFIRMATION_LOGO, CONFIRMATION_FONTS, generatePaymentConfirmationPdf } = await import('./payment-confirmation-pdf');
      const { confirmationPdfToJpg, downloadConfirmationJpg } = await import('./payment-confirmation-jpg');
      const response = await fetch(CONFIRMATION_LOGO, { credentials: 'same-origin' });
      if (!response.ok) throw new Error('Logo resmi PDF tidak tersedia.');
      const fontEntries = await Promise.all(Object.entries(CONFIRMATION_FONTS).map(async ([key, url]) => {
        const res = await fetch(url, { credentials: 'same-origin' });
        if (!res.ok) throw new Error('Font PDF tidak tersedia.');
        return [key, new Uint8Array(await res.arrayBuffer())] as const;
      }));
      const fonts = Object.fromEntries(fontEntries) as unknown as Parameters<typeof generatePaymentConfirmationPdf>[2];
      const bytes = await generatePaymentConfirmationPdf(data, new Uint8Array(await response.arrayBuffer()), fonts);
      const jpg = await confirmationPdfToJpg(bytes);
      if (!active.current) throw new Error('Sesi berubah; unduhan dibatalkan.');
      return () => downloadConfirmationJpg(jpg, data);
    },
    reserveWhatsApp: reserveConfirmationWhatsAppWindow,
    thermalEnabled: () => featureFlags.receipt58mm,
    print: async (number) => {
      if (!active.current) throw new Error('Akses belum siap atau ditolak.');
      if (printing.current) throw new Error('Cetak struk sedang diproses.');
      printing.current = true;
      let popup: Window | null = null;
      try {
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
  return { state, ...actions, pdfAvailable: pdfAccess.current, thermalAvailable: featureFlags.receipt58mm };
}
