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

export const WHATSAPP_PWA_EXTENSION_ID = 'cdidifgbeihjbabhjkhgimjleclmjlcb';
const PWA_ORIGIN = 'https://app.baturaden25.com';
type PwaRuntime = {
  lastError?: { message?: string };
  sendMessage: (extensionId: string, request: { type: string; phone: string; draft?: string }, callback: (reply: unknown) => void) => void;
};
type PwaResult = 'focused' | 'navigated' | 'draft-unconfirmed' | 'unavailable' | 'unconfirmed';
function getPwaRuntime(): PwaRuntime | undefined {
  if (typeof window === 'undefined' || window.location.origin !== PWA_ORIGIN) return undefined;
  const runtime = (globalThis as typeof globalThis & { chrome?: { runtime?: PwaRuntime } }).chrome?.runtime;
  return typeof runtime?.sendMessage === 'function' ? runtime : undefined;
}

/** No external message except to the fixed extension, validated phone and optional bounded draft.
 * A timeout is ambiguous: do not auto-open another link or retry. */
export function requestWhatsAppPwa(phone: string, draft?: string, runtime = getPwaRuntime(), timeoutMs = 5000): Promise<PwaResult> {
  const number = whatsAppReservationRecipient(phone);
  if (!number || !runtime || (draft !== undefined && draft.length > 1500)) return Promise.resolve('unavailable');
  return new Promise(resolve => {
    let settled = false;
    const finish = (value: PwaResult) => { if (settled) return; settled = true; clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => finish('unconfirmed'), timeoutMs);
    try {
      runtime.sendMessage(WHATSAPP_PWA_EXTENSION_ID, { type: 'B25_OPEN_WHATSAPP_CHAT_V1', phone: number, ...(draft ? { draft } : {}) }, reply => {
        if (runtime.lastError) { finish('unavailable'); return; }
        const result = reply as { ok?: unknown; focused?: unknown; draftIncluded?: unknown } | null;
        // Older pendamping versions may return success for the recipient alone.
        // Even a positive acknowledgement only confirms navigation, not the WA composer.
        if (result?.ok === true && draft && result.draftIncluded !== true) finish('draft-unconfirmed');
        else if (result?.ok === true) finish(result.focused === true ? 'focused' : 'navigated');
        else finish('unavailable');
      });
    } catch { finish('unavailable'); }
  });
}
function openWindowsWhatsAppFallback(target: NonNullable<ReturnType<typeof whatsAppTargetLinks>>, message?: string, notice?: string) {
  const prior = document.getElementById('b25-whatsapp-target');
  if (prior instanceof HTMLDialogElement) prior.close();
  prior?.remove();
  const dialog = document.createElement('dialog');
  dialog.id = 'b25-whatsapp-target';
  dialog.setAttribute('aria-label','Buka chat WhatsApp');
  dialog.style.cssText = 'width:min(420px,92vw);max-height:85dvh;overflow:auto;border:1px solid #cfb475;border-radius:16px;padding:20px;background:#fffdf8;color:#29231a;box-shadow:0 14px 50px #0005;pointer-events:auto';
  renderWhatsAppTarget(dialog, target, message, () => dialog.close(), notice);
  dialog.addEventListener('close', () => dialog.remove(), { once:true });
  document.body.appendChild(dialog);
  dialog.showModal();
}
let contactGeneration = 0;
export function openWhatsApp(phone: string, message?: string) {
  const target = whatsAppTargetLinks(phone, message);
  if (!target) return;
  if (isWindowsWhatsApp()) {
    const generation = ++contactGeneration;
    const runtime = getPwaRuntime();
    if (!runtime) { openWindowsWhatsAppFallback(target, message); return; }
    // Extension changes only one existing WhatsApp tab; on failure leave the explicit HTTPS recovery.
    void requestWhatsAppPwa(target.number,message,runtime).then(result => {
      if (generation !== contactGeneration || (result === 'focused' && !message)) return;
      // Keep a copyable, exact draft in Management even after a successful handoff.
      // WhatsApp is cross-origin; a tab navigation reply cannot prove composer content.
      const notice = result === 'focused' ? 'PWA sudah diarahkan dengan draf. Periksa nomor dan isi pesan di WhatsApp; jika kosong, salin draf di bawah.'
        : result === 'draft-unconfirmed' ? 'Nomor sudah diarahkan, tetapi pendamping belum mengonfirmasi draf. Periksa WhatsApp; perbarui pendamping atau salin draf di bawah.'
        : result === 'navigated' ? 'PWA sudah diarahkan. Pilih jendela WhatsApp secara manual dan periksa nomor sebelum mengulangi.'
        : result === 'unconfirmed' ? 'Respons PWA belum terkonfirmasi. Periksa jendela WhatsApp dahulu; tidak ada percobaan otomatis ulang.'
        : 'Pendamping PWA belum tersedia atau jendela WhatsApp tidak tunggal. Gunakan jalur cadangan atau periksa ekstensi.';
      openWindowsWhatsAppFallback(target,message,notice);
    });
    return;
  }
  const url = whatsAppContactUrl(target.number, message);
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

export function isWindowsWhatsApp(userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  return /Windows NT/i.test(userAgent) && !/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
}

/** Each HTTPS alternative retains the same validated recipient. Windows
 * native protocol is deliberately retired: Owner confirmed wa.me opens the
 * intended chat, while whatsapp:// opened the wrong surface or failed.
 * Preserve the complete encoded draft if one was prepared; plain contacts stay number-only. */
export function whatsAppTargetLinks(phone: string, message?: string) {
  const number = whatsAppReservationRecipient(phone);
  if (!number) return undefined;
  return {
    number,
    web: whatsAppReservationWebUrl(number, message)!,
    official: whatsAppReservationChatUrl(number, message)!,
  };
}

/** Owner-confirmed wa.me is the primary desktop handoff. The user chooses
 * "Buka aplikasi" on WhatsApp's own page. Direct Web remains an explicit
 * alternative; we cannot verify a cross-origin or native chat actually opened.
 * Text and data are DOM properties, never HTML interpolation. */
export function renderWhatsAppTarget(root: HTMLElement, target: NonNullable<ReturnType<typeof whatsAppTargetLinks>>, message?: string, close?: () => void, notice?: string) {
  const doc = root.ownerDocument;
  const panel = doc.createElement('section');
  panel.style.cssText = 'display:grid;gap:12px;font:14px/1.5 system-ui,sans-serif;max-width:440px;margin:auto;color:#29231a';
  const heading = doc.createElement('h2');
  heading.textContent = 'Buka chat WhatsApp';
  heading.style.cssText = 'font-size:20px;margin:0;font-weight:700';
  const number = doc.createElement('input');
  number.readOnly = true; number.value = '+' + target.number;
  number.setAttribute('aria-label','Nomor WhatsApp tujuan');
  number.style.cssText = 'font:600 18px system-ui;padding:10px;border:1px solid #d6c9ac;border-radius:8px;width:100%;box-sizing:border-box;background:#fff';
  const hint = doc.createElement('p');
  hint.textContent = 'Untuk Desktop, pilih Buka aplikasi pada halaman resmi WhatsApp. Jika Web hanya membuka beranda, gunakan jalur resmi yang sama lalu pilih Gunakan WhatsApp Web bila tersedia. Pastikan nomor tujuan cocok. Pesan tidak dikirim otomatis.';
  hint.style.margin = '0';
  panel.append(heading,number,hint);
  if (notice) {
    const warning = doc.createElement('p');
    warning.textContent = notice; warning.setAttribute('role','status'); warning.style.margin='0';
    panel.appendChild(warning);
  }
  const makeLink = (label: string, href: string, primary = false) => {
    const link = doc.createElement('a');
    link.textContent = label; link.href = href;
    link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.style.cssText = 'display:block;text-align:center;padding:11px;border-radius:9px;border:1px solid #168844;text-decoration:none;font-weight:600;' + (primary ? 'background:#116238;color:#fff' : 'background:#fff;color:#116238');
    panel.appendChild(link);
  };

  const status = doc.createElement('p');
  status.setAttribute('role','status'); status.style.margin='0';
  // Preserve the authorized draft across explicit fallback choices. Never send automatically.
  if (getPwaRuntime()) {
    const pwa = doc.createElement('button');
    pwa.type='button'; pwa.textContent='Buka WhatsApp PWA';
    pwa.style.cssText='padding:11px;border:1px solid #168844;border-radius:9px;background:#116238;color:#fff;font-weight:600;cursor:pointer';
    pwa.addEventListener('click',async()=>{
      pwa.disabled=true;
      try {
        const result=await requestWhatsAppPwa(target.number,message);
        status.textContent=result==='focused'?'PWA diarahkan. Periksa nomor dan isi pesan; salin draf jika diperlukan.'
          :result==='draft-unconfirmed'?'Nomor diarahkan, tetapi draf belum terkonfirmasi. Perbarui pendamping atau salin draf.'
          :result==='navigated'?'PWA diarahkan; pilih jendela secara manual.'
          :result==='unconfirmed'?'Respons belum terkonfirmasi. Periksa PWA sebelum mencoba lagi.'
          :'PWA belum tersedia atau jendela tidak tunggal. Gunakan jalur cadangan.';
      } finally {pwa.disabled=false;}
    });
    panel.appendChild(pwa);
  }
  const links = whatsAppTargetLinks(target.number, message) ?? target;
  makeLink('Buka WhatsApp Desktop (wa.me)',links.official,true);
  makeLink('Buka chat di WhatsApp Web',links.web);
  const copyButton = (label: string, field: HTMLInputElement | HTMLTextAreaElement) => {
    const button = doc.createElement('button');
    button.type='button'; button.textContent=label;
    button.style.cssText='padding:9px;border:1px solid #cbb98f;border-radius:8px;background:#f8f0dc;color:#342819;cursor:pointer;font:600 14px system-ui';
    button.addEventListener('click',async()=>{
      field.select();
      try {
        const clipboard=doc.defaultView?.navigator.clipboard;
        if(!clipboard) throw new Error('Clipboard unavailable');
        await clipboard.writeText(field.value);
        status.textContent='Disalin. Tempel pada WhatsApp secara manual.';
      } catch { status.textContent='Teks dipilih. Tekan Ctrl+C untuk menyalin.'; }
    });
    panel.appendChild(button);
  };
  copyButton('Salin nomor tujuan',number);
  if(message) {
    const draft=doc.createElement('textarea');
    draft.readOnly=true; draft.value=message; draft.rows=5;
    draft.setAttribute('aria-label','Draf pesan WhatsApp');
    draft.style.cssText='width:100%;box-sizing:border-box;padding:10px;border:1px solid #d6c9ac;border-radius:8px;resize:vertical;font:13px/1.5 system-ui';
    panel.appendChild(draft); copyButton('Salin pesan sesuai transaksi',draft);
  }
  panel.appendChild(status);
  if(close) {
    const done=doc.createElement('button');
    done.type='button'; done.textContent='Tutup';
    done.style.cssText='padding:9px;border:1px solid #d6c9ac;border-radius:8px;background:white;color:#342819;cursor:pointer';
    done.addEventListener('click',close);
    panel.appendChild(done);
  }
  root.replaceChildren(panel);
}
