import { LineCapStyle, PDFDocument, StandardFonts, rgb, setCharacterSpacing } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { confirmationMoney, confirmationStayDisplayTimes, confirmationReceiptPresentation, type PaymentConfirmation } from './payment-confirmation';
import { confirmationDownloadFilename } from './payment-confirmation-filename';

// Exact bundled copy of the official public brand asset (Git blob 19fad2e474a0c947e8ff1e0d6ffa234cfe824375).
export const CONFIRMATION_LOGO = '/assets/email/b25-daily-weekly.png';
export const CONFIRMATION_EMAIL = 'hello@baturaden25.com';
export const CONFIRMATION_WHATSAPP_LABEL = 'Reservasi & Informasi (24 Jam)';
export const CONFIRMATION_FEEDBACK_LABEL = 'Kritik & Saran';

export type ConfirmationFontBytes = { serif: Uint8Array; regular: Uint8Array; medium: Uint8Array; bold: Uint8Array; italic: Uint8Array; script: Uint8Array };
export const CONFIRMATION_FONTS: Record<keyof ConfirmationFontBytes, string> = {
  serif: '/fonts/pdf/merriweather-latin-900-normal.ttf',
  regular: '/fonts/pdf/roboto-latin-400-normal.ttf',
  medium: '/fonts/pdf/roboto-latin-500-normal.ttf',
  bold: '/fonts/pdf/roboto-latin-700-normal.ttf',
  italic: '/fonts/pdf/roboto-latin-400-italic.ttf',
  script: '/fonts/pdf/great-vibes-latin-400-normal.ttf',
};

const ICON = {
  user: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0',
  door: 'M13 4h3a2 2 0 0 1 2 2v14 M2 20h3 M13 20h9 M10 12v.01 M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z',
  box: 'M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z M12 22V12 M3.29 7L12 12l8.71-5 M7.5 4.27l9 5.15',
  cal: 'M8 2v4 M16 2v4 M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M3 10h18 M8 14h.5 M12 14h.5 M16 14h.5 M8 18h.5 M12 18h.5 M16 18h.5',
  card: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M2 10h20',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0 M22 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
};

/** Byte generator only. White paper and restrained accent from the official DAILY & WEEKLY logo. */
export async function generatePaymentConfirmationPdf(data: PaymentConfirmation, logoPng: Uint8Array, fontBytes?: ConfirmationFontBytes) {
  const pdf = await PDFDocument.create();
  const presentation = confirmationReceiptPresentation(data);
  pdf.setTitle(presentation.title);
  pdf.setAuthor(data.business.name);
  let font: PDFFont, medium: PDFFont, bold: PDFFont, serif: PDFFont, italic: PDFFont;
  if (fontBytes) {
    pdf.registerFontkit(fontkit);
    [font, medium, bold, serif , italic] = (await Promise.all([fontBytes.regular, fontBytes.medium, fontBytes.bold, fontBytes.serif, fontBytes.italic].map(b => pdf.embedFont(b, { subset: true })))) as [PDFFont, PDFFont, PDFFont, PDFFont, PDFFont];
  } else {
    font = await pdf.embedFont(StandardFonts.Helvetica);
    medium = font;
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    serif = await pdf.embedFont(StandardFonts.TimesRomanBold);
    italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  }
  const logo = await pdf.embedPng(logoPng);
  const blue = rgb(1/255, 142/255, 253/255); // Logo verification badge accent only.
  const blueSoft = rgb(1, 1, 1);
  const line = rgb(0.87, 0.87, 0.87);
  const ink = rgb(0.06, 0.07, 0.09);
  const text2 = rgb(0.13, 0.14, 0.17);
  const green = rgb(0.11, 0.6, 0.18);
  const amber = rgb(0.8, 0.5, 0.05);
  const red = rgb(0.8, 0.18, 0.18);
  const white = rgb(1, 1, 1);
  const width = 841.89, height = 595.28;
  const panelTop = 436, panelBottom = 100, bottom = panelBottom + 2;
  const LX = 28, LW = 392, RX = 431, RW = 384;

  function clean(text: string) { return text.replace(/[\r\n\t\u0000-\u001f]/g, ' '); }
  const charset = new Map<PDFFont, Set<number>>();
  function check(f: PDFFont, ch: string) {
    if (fontBytes) {
      if (!charset.has(f)) charset.set(f, new Set(f.getCharacterSet()));
      if (!charset.get(f)!.has(ch.codePointAt(0)!)) throw new Error('bad');
    } else f.encodeText(ch);
  }
  function wrap(text: string, maxWidth: number, size = 9, f = font) {
    const lines: string[] = [];
    let current = '';
    for (const character of clean(text)) {
      try {
        if (f.widthOfTextAtSize(current + character, size) > maxWidth && current) { lines.push(current); current = ''; }
        if (character !== ' ') check(f, character);
      } catch {
        throw new Error('Karakter dokumen belum didukung font PDF. Jangan mengganti nama tamu; minta penambahan font Unicode.');
      }
      current += character;
    }
    lines.push(current);
    return lines;
  }
  function spacedWidth(text: string, size: number, f: PDFFont, gap: number) {
    return f.widthOfTextAtSize(text, size) + gap * (text.length - 1);
  }
  function spaced(page: PDFPage, text: string, x: number, y: number, size: number, f: PDFFont, gap: number, color = ink) {
    page.pushOperators(setCharacterSpacing(gap));
    page.drawText(text, { x, y, size, font: f, color });
    page.pushOperators(setCharacterSpacing(0));
  }
  const right = (page: PDFPage, text: string, xr: number, y: number, size: number, f = font, color = ink) =>
    page.drawText(text, { x: xr - f.widthOfTextAtSize(text, size), y, size, font: f, color });
  function rounded(page: PDFPage, x: number, y: number, w: number, h: number, r: number, opts: { color?: ReturnType<typeof rgb>; borderColor?: ReturnType<typeof rgb>; borderWidth?: number; opacity?: number }) {
    const path = `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} H ${r} A ${r} ${r} 0 0 1 0 ${h - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
    page.drawSvgPath(path, { x, y: y + h, ...opts, ...(opts.opacity !== undefined ? { borderOpacity: opts.opacity } : {}) });
  }
  const icon = (page: PDFPage, d: string, x: number, y: number, s = 0.72) =>
    page.drawSvgPath(d, { x, y: y + 24 * s, scale: s, borderColor: blue, borderWidth: 1.9, borderLineCap: LineCapStyle.Round });
  const money = (v: number) => confirmationMoney(v).replace(/^Rp\s+/, 'Rp');
  const when = (v: string) => v.replace(/ WIB$/, '').replace(', ', '  ·  ').replace(/(\d{2}):(\d{2})/, '$1.$2');
  const invoiceDate = data.generatedAt.split(',')[0]!.toUpperCase();

  const pages: PDFPage[] = [];
  function pageAt(index: number) {
    while (pages.length <= index) {
      const page = pdf.addPage([width, height]);
      page.drawRectangle({ x: 0, y: 0, width, height, color: white });
      // Logo wordmark + tagline.
      const cx = 137;
      const logoH = 64;
      const logoW = (logoH * logo.width) / logo.height;
      page.drawImage(logo, { x: cx - logoW / 2 + 4, y: 490, width: logoW, height: logoH });
      const tag = 'Nyaman Seperti di Rumah Sendiri';
      page.drawText(tag, { x: cx - italic.widthOfTextAtSize(tag, 10.5) / 2, y: 476, size: 10.5, font: italic, color: ink });
      page.drawLine({ start: { x: 238.5, y: 556 }, end: { x: 238.5, y: 472 }, color: blue, thickness: 1.5 });
      const titleSize = 18;
      page.drawText(presentation.title, {x:256,y:532,size:titleSize,font:serif,color:ink});
      const subtype = data.origin === 'BOOKING' ? 'BOOKING' : 'WALK-IN';
      const life = ({booking:'BOOKED',check_in:'CHECKED IN',check_out:'CHECKED OUT',cancelled:'CANCELLED'} as Record<string,string>)[data.transactionStatus] ?? data.transactionStatus.toUpperCase();
      page.drawText(subtype + ' / ' + life, {x:258,y:510,size:11,font:bold,color:blue});
      wrap(presentation.note, 376, 10.5).forEach((lineText,index) =>
        page.drawText(lineText,{x:258,y:491-index*13,size:10.5,font,color:text2}));
      page.drawText('PAYMENT CONFIRMATION', {x:258,y:460,size:8,font:medium,color:text2});
      const xr = 810;
      const lbl = 'TRANSACTION ID';
      spaced(page, lbl, xr - spacedWidth(lbl, 8.5, font, 1.6), 521, 8.5, font, 1.6);
      right(page, data.transactionNumber, xr, 500, 15, bold);
      page.drawRectangle({ x: xr - 36, y: 486.5, width: 36, height: 2.6, color: blue });
      spaced(page, invoiceDate, xr - spacedWidth(invoiceDate, 10, font, 1.4), 468, 10, font, 1.4);
      for (const [x, w] of [[LX, LW], [RX, RW]] as const) {
        rounded(page, x, panelBottom, w, panelTop - panelBottom, 9, { color: white, borderColor: line, borderWidth: 0.8 });
        rounded(page, x, panelBottom, w, panelTop - panelBottom, 9, { borderColor: line, borderWidth: 0.8 });
      }
      if (pages.length > 0) page.drawText('(continued)', { x: LX + 18, y: panelTop - 14, size: 7.5, font, color: text2 });
      pages.push(page);
    }
    return pages[index]!;
  }
  function cursor(x: number) { return { x, page: 0, y: 411 }; }
  type Cursor = ReturnType<typeof cursor>;
  function need(c: Cursor, h: number, onBreak?: () => void) {
    if (c.y - h < bottom) { c.page++; c.y = 411; onBreak?.(); }
  }

  // ---------- Left: guest & reservation ----------
  const L = cursor(52);
  let pg = pageAt(0);
  spaced(pg, 'GUEST & STAY DETAILS', 52, 411, 13, serif, 1.1);
  pg.drawRectangle({ x: 46, y: 399, width: 359, height: 1.6, color: blue });
  L.y = 371;
  const methods = [...new Set(data.history.filter(h => h.type !== 'refund').map(h => h.method))].join(', ') || '—';
  const stayTimes = confirmationStayDisplayTimes(data.times);
  pg.drawText('All times WIB (UTC+7)', {x:52,y:385,size:8,font,color:text2});
  const fields: [keyof typeof ICON, string, string][] = [
    ['user', 'Guest Name', data.guest.name],
    ['door', 'Room / Type', `${data.room.number} / ${data.room.type}`],
    ['box', 'Package', [data.package.code, data.package.name].filter(Boolean).join(' / ')],
    ['cal', data.transactionStatus === 'booking' ? 'Scheduled Check-in' : 'Check-in', when(stayTimes.checkIn)],
    ['cal', stayTimes.actualCheckOut ? 'Check-out Actual' : 'Check-out Due', when(stayTimes.checkOut)],
    ['card', 'Payment Method', methods],
    ['users', 'Guests', `${data.guests.total} person / +${data.guests.extra} extra`],
  ];
  for (const [ic, label, value] of fields) {
    const lines = wrap(value, 405 - 224, 12.5);
    lines.forEach((t, i) => {
      need(L, 22);
      pg = pageAt(L.page);
      if (i === 0) {
        icon(pg, ICON[ic], 52, L.y - 4);
        pg.drawText(label, { x: 93, y: L.y, size: 11, font, color: text2 });
        pg.drawText(':', { x: 205, y: L.y, size: 11, font, color: text2 });
      }
      pg.drawText(t, { x: 224, y: L.y, size: 12.5, font, color: ink });
      if (i < lines.length - 1) L.y -= 16;
    });
    pageAt(L.page).drawLine({ start: { x: 46, y: L.y - 12 }, end: { x: 405, y: L.y - 12 }, color: line, thickness: 0.7 });
    L.y -= 34;
  }

  // ---------- Right: simple itemized bill and payment history ----------
  const R = cursor(450);
  const rl = 444, rr = 805;
  pg = pageAt(0);
  spaced(pg,'PAYMENT SUMMARY',450,411,13,serif,1.1);
  pg.drawLine({start:{x:rl,y:399},end:{x:rr,y:399},color:blue,thickness:1.1});
  R.y=381;
  const lineItem = (label:string,value:number,emphasis=false) => {
    const lines = wrap(label,230,10,emphasis?bold:font);
    need(R,lines.length*12+7);
    const p=pageAt(R.page);
    lines.forEach((lineText,i)=>p.drawText(lineText,{x:453,y:R.y-i*12,size:10,font:emphasis?bold:font,color:ink}));
    right(p,money(value),796,R.y,emphasis?12:10,emphasis?bold:font);
    R.y-=lines.length*12+7;
  };
  lineItem('Room package',data.totals.room);
  if(data.totals.extraGuest>0)lineItem('Extra guest ('+data.guests.extra+' x '+money(data.guests.unitPrice)+')',data.totals.extraGuest);
  if(data.charges?.roomTransfer>0)lineItem('Room transfer',data.charges.roomTransfer);
  if(data.charges?.extend>0)lineItem('Extend',data.charges.extend);
  if(data.charges?.overtime>0)lineItem('Overtime',data.charges.overtime);
  need(R,21);
  pg=pageAt(R.page);
  pg.drawLine({start:{x:rl,y:R.y+8},end:{x:rr,y:R.y+8},color:blue,thickness:.9});
  lineItem('Grand Total',data.totals.bill,true);
  if(presentation.kind==='BOOKING_DP'||presentation.kind==='BOOKING_SETTLEMENT'||presentation.kind==='BOOKING_PARTIAL'){
    lineItem('Deposit received',presentation.dp);
    if(presentation.other>0)lineItem(presentation.kind==='BOOKING_SETTLEMENT'?'Settlement received':'Subsequent payment',presentation.other);
  }
  if(data.totals.refunded>0){lineItem('Gross payments',data.totals.grossPaid);lineItem('Refunded',data.totals.refunded);}
  lineItem('Net amount paid',data.totals.netPaid,true);
  lineItem('Remaining balance',data.totals.remaining,true);
  if(data.totals.credit>0)lineItem('Credit / overpayment',data.totals.credit);
  need(R,26);
  pg=pageAt(R.page);
  const status = data.totals.status;
  const statusColor = status==='PAID'?green:status==='PARTIALLY PAID'?amber:red;
  pg.drawText('Payment status: '+status,{x:453,y:R.y,size:11,font:bold,color:statusColor});
  R.y-=25;

  const header = () => {
    const p=pageAt(R.page);
    p.drawText('PAYMENT HISTORY',{x:450,y:R.y,size:11,font:bold,color:ink});
    R.y-=16;
    p.drawRectangle({x:rl,y:R.y-5,width:rr-rl,height:15,color:blueSoft});
    p.drawText('DATE / TIME (WIB)',{x:450,y:R.y,size:8,font:medium,color:ink});
    p.drawText('TYPE',{x:578,y:R.y,size:8,font:medium,color:ink});
    p.drawText('METHOD',{x:649,y:R.y,size:8,font:medium,color:ink});
    right(p,'AMOUNT',796,R.y,8,medium);
    R.y-=20;
  };
  need(R,53);
  header();
  if(!data.history.length){
    need(R,14,header);
    pageAt(R.page).drawText('No payments recorded',{x:450,y:R.y,size:9,font,color:text2});
    R.y-=18;
  }
  for(const h of data.history){
    const label=h.type==='refund'?'Refund':h.kind==='Deposit (DP)'?(presentation.kind==='BOOKING_FULL'?'Full payment':'DP'):
      h.chargeKind?h.kind:(data.origin==='WALK_IN'?'Payment':presentation.dp>0?'Settlement':'Payment');
    const dateLines=wrap(when(h.date),121,9);
    const typeLines=wrap(label,66,9);
    const methodLines=wrap(h.method,68,9);
    const amountLines=wrap((h.type==='refund'?'-':'')+money(h.amount),74,9);
    const rows=Math.max(dateLines.length,typeLines.length,methodLines.length,amountLines.length);
    const rowH=rows*11+6;
    need(R,rowH,header);
    const p=pageAt(R.page);
    dateLines.forEach((v,i)=>p.drawText(v,{x:450,y:R.y-i*11,size:9,font,color:ink}));
    typeLines.forEach((v,i)=>p.drawText(v,{x:578,y:R.y-i*11,size:9,font,color:h.type==='refund'?red:ink}));
    methodLines.forEach((v,i)=>p.drawText(v,{x:649,y:R.y-i*11,size:9,font,color:ink}));
    amountLines.forEach((v,i)=>right(p,v,796,R.y-i*11,9,font,h.type==='refund'?red:ink));
    p.drawLine({start:{x:rl,y:R.y-rowH+9},end:{x:rr,y:R.y-rowH+9},color:line,thickness:.55});
    R.y-=rowH;
  }

  // ---------- Footer on every page ----------
  const lastPage = Math.max(L.page, R.page);
  const all = pages.slice(0, lastPage + 1);
  const addr = clean([data.business.address, data.business.city].filter(Boolean).join(', '));
  all.forEach((p, index) => {
    p.drawRectangle({ x: 28, y: 85, width: 787, height: 1.4, color: blue });
    p.drawText('Thank you for your payment', { x: 45, y: 53, size: 14, font: bold, color: blue });
    p.drawText('Document generated: '+data.generatedAt, {x:45,y:33,size:9,font,color:text2});
    p.drawRectangle({ x: 503.5, y: 24, width: 1.4, height: 46, color: blue });
    p.drawSvgPath('M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z', { x: 545, y: 70, scale: 0.65, color: blue });
    p.drawCircle({ x: 552.8, y: 64.2, size: 2.1, color: white });
    const addressLines = wrap(addr,238,8.5);
    if(addressLines.length>3)throw new Error('Alamat resmi terlalu panjang untuk footer dokumen.');
    addressLines.forEach((v,i)=>p.drawText(v,{x:573,y:72-i*10,size:8.5,font,color:ink}));
    p.drawSvgPath('M7.9 20A9 9 0 1 0 4 16.1L2 22Z', { x: 544, y: 45, scale: 0.68, borderColor: blue, borderWidth: 1.9 });
    p.drawSvgPath('M9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.4-1.8-1-0.9 0.8c-1-0.4-2-1.4-2.4-2.4l0.8-0.9-1-1.8z', { x: 544, y: 45, scale: 0.68, color: blue });
    p.drawText(`${CONFIRMATION_WHATSAPP_LABEL}: ${clean(data.business.whatsapp)}`, { x: 573, y: 31, size: 8, font, color: ink });
    p.drawText(`${CONFIRMATION_FEEDBACK_LABEL}: ${CONFIRMATION_EMAIL}`, { x: 573, y: 19, size: 8, font, color: ink });
    if (all.length > 1) right(p, `Page ${index + 1} / ${all.length}`, 812, 8, 7, font, text2);
  });
  return pdf.save();
}

/** Local Blob download, no upload/public URL, print dialog or receipt/finance RPC. */
export function downloadConfirmationBytes(bytes: Uint8Array, data: PaymentConfirmation) {
  const blob = new Blob([new Uint8Array(bytes).buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = confirmationDownloadFilename(data, 'pdf');
  document.body.appendChild(anchor);
  try { anchor.click(); } finally { anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
}
