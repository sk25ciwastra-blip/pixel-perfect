export function normalizeWhatsAppNumber(value: string) {
  const digits = value.replace(/\D/g, '');

  if (!digits) return '';

  if (digits.startsWith('62')) {
    return digits;
  }

  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }

  return digits;
}

export function whatsAppDraftUrl(phone: string, message?: string) {
  const number = whatsAppReservationRecipient(phone);
  if (!number) return undefined;
  const text = message ? `&text=${encodeURIComponent(message)}` : '';
  return `https://web.whatsapp.com/send?phone=${number}${text}`;
}

export function openWhatsApp(phone: string, message?: string) {
  const url = whatsAppContactUrl(phone, message);
  if (url) window.open(url, '_blank', 'noopener,noreferrer');
}

/** Open a specific guest chat via the official click-to-chat endpoint.
 * Keep the existing web.whatsapp.com helper unchanged for other workflows.
 */
export function whatsAppReservationRecipient(phone: string): string | undefined {
  if (!/^\+?[\d\s().-]+$/.test(phone.trim())) return undefined;
  let number = normalizeWhatsAppNumber(phone);
  // Some historical guest records omit the Indonesian country prefix.
  if (/^8[1-9]\d{7,12}$/.test(number)) number = `62${number}`;
  return /^62[1-9]\d{7,12}$/.test(number) ? number : undefined;
}

export function whatsAppReservationChatUrl(phone: string, message?: string) {
  const number = whatsAppReservationRecipient(phone);
  if (!number) return undefined;
  return `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
}

/** Desktop fallback: bypass wa.me → api.whatsapp.com redirect and enter WhatsApp Web directly. */
export function whatsAppReservationWebUrl(phone: string, message?: string) {
  const number = whatsAppReservationRecipient(phone);
  if (!number) return undefined;
  return `https://web.whatsapp.com/send?phone=${number}${message ? `&text=${encodeURIComponent(message)}` : ''}`;
}

/** Desktop retains the Owner-proven direct WhatsApp Web route. Mobile uses
 * click-to-chat instead of forcing the desktop Web client. No automatic send. */
export function whatsAppContactUrl(phone: string, message?: string, userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)
    ? whatsAppReservationChatUrl(phone, message)
    : whatsAppDraftUrl(phone, message);
}

type ContactTransaction = {
  transaction_number: string;
  status: string;
  scheduled_check_in?: string | null;
  scheduled_check_out?: string | null;
  started_at?: string | null;
  ends_at?: string | null;
  checked_out_at?: string | null;
};
const cleanLine = (value: string | null | undefined) => (value ?? '').replace(/[\r\n\u0000-\u001f\u007f]/g, ' ').trim().slice(0,160);
const contactTime = (value: string | null | undefined) => value && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat('id-ID', { timeZone:'Asia/Jakarta', day:'2-digit', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit', hourCycle:'h23' }).format(new Date(value)).replace(' pukul ', ', ') + ' WIB'
  : null;

/** Ordinary manual contact draft, NOT an official payment confirmation or a
 * timed reminder. Uses only the clicked transaction's visible context. No
 * amount/DP/charge, no automated message and no claimed payment status. */
export function contextualTransactionDraft(transaction: ContactTransaction, guestName?: string | null, roomNumber?: string | null, roomType?: string | null, packageName?: string | null) {
  const name = cleanLine(guestName);
  const lines = [name ? `Halo Kak ${name}, kami dari Baturaden 25 Homestay.` : 'Halo Kak, kami dari Baturaden 25 Homestay.'];
  const number = cleanLine(transaction.transaction_number);
  if (number) lines.push(`No. Transaksi: ${number}`);
  const room = [cleanLine(roomNumber),cleanLine(roomType)].filter(Boolean).join(' · ');
  const pkg = cleanLine(packageName);
  function time(label: string, value: string | null | undefined) {
    const formatted = contactTime(value);
    if (formatted) lines.push(`${label}: ${formatted}`);
  }
  switch(transaction.status) {
    case 'booking':
      lines.push('Kami menghubungi Kakak terkait jadwal Booking berikut.');
      if (room) lines.push(`Kamar: ${room}`);
      if (pkg) lines.push(`Paket: ${pkg}`);
      time('Jadwal Check-in',transaction.scheduled_check_in);
      time('Jadwal Check-out',transaction.scheduled_check_out);
      break;
    case 'check_in':
      lines.push('Kami menghubungi Kakak terkait waktu menginap saat ini.');
      if (room) lines.push(`Kamar: ${room}`);
      if (pkg) lines.push(`Paket: ${pkg}`);
      time('Check-in',transaction.started_at);
      time('Batas Check-out',transaction.ends_at);
      break;
    case 'check_out':
      lines.push('Terima kasih telah menginap di Baturaden 25 Homestay.');
      time('Check-out',transaction.checked_out_at);
      break;
    case 'cancelled':
      lines.push('Kami menghubungi Kakak terkait transaksi yang dibatalkan.');
      break;
    default:
      lines.push('Kami menghubungi Kakak terkait transaksi tersebut.');
  }
  if(transaction.status !== 'check_out') lines.push('Terima kasih.');
  return lines.join('\n');
}
