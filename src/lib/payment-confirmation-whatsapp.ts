import { whatsAppReservationRecipient, whatsAppContactUrl, isWindowsWhatsApp, whatsAppTargetLinks, renderWhatsAppTarget } from './whatsapp';
export type ConfirmationWhatsAppWindow = { navigate: (phone: string, message?: string) => void; close: () => void };

/** Call directly from the click, before any await. No guest data enters this tab yet. */
export function reserveConfirmationWhatsAppWindow(): ConfirmationWhatsAppWindow {
  // noopener/noreferrer window features return null even on success. Retain the
  // blank handle for cancellation, sever opener before any external navigation.
  const popup = window.open('about:blank', '_blank');
  if (!popup) throw new Error('Popup WhatsApp diblokir. Izinkan popup lalu klik Buka WhatsApp kembali.');
  const close = () => { if (!popup.closed) popup.close(); };
  try {
    popup.opener = null;
    const policy = popup.document.createElement('meta');
    policy.name = 'referrer';
    policy.content = 'no-referrer';
    popup.document.head.appendChild(policy);
    popup.document.title = 'Menyiapkan WhatsApp';
    popup.document.body.textContent = 'Memverifikasi akses. Tutup tab ini untuk membatalkan.';
  } catch (error) { close(); throw error; }
  return {
    close,
    navigate(phone, message) {
      if (popup.closed) throw new Error('Tab WhatsApp sudah ditutup; klik Buka WhatsApp kembali.');
      const recipient = whatsAppReservationRecipient(phone);
      if (!recipient) throw new Error('Nomor WhatsApp belum valid.');
      if (isWindowsWhatsApp()) {
        const target = whatsAppTargetLinks(recipient);
        if (!target) throw new Error('Nomor WhatsApp belum valid.');
        // The asynchronous ledger check consumed the original gesture.
        // Provide real clickable links instead of an auto-launch that Windows
        // may ignore. Leave the exact recipient and draft visible.
        popup.document.title = 'Chat WhatsApp tujuan';
        popup.document.body.style.cssText = 'margin:24px;background:#fffdf8';
        renderWhatsAppTarget(popup.document.body, target, message, close);
        return;
      }
      const mobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      const url = whatsAppContactUrl(recipient, mobile ? message : undefined);
      if (!url) throw new Error('Nomor WhatsApp belum valid.');
      popup.location.replace(url);
    },
  };
}
