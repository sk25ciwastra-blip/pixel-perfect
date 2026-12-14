import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { confirmationMoney, confirmationStayDisplayTimes, confirmationReceiptPresentation, type PaymentConfirmation } from './payment-confirmation';
import { confirmationDownloadFilename } from './payment-confirmation-filename';

// Exact bundled copy of the official public brand asset (Git blob 19fad2e474a0c947e8ff1e0d6ffa234cfe824375).
export const CONFIRMATION_LOGO = '/assets/email/b25-daily-weekly.png';
export const CONFIRMATION_EMAIL = 'hello@baturaden25.com';
// Owner-approved public contact; older ACTIVE templates contain 0811669505.
// Display only: keep original template identity intact for ledger revalidation.
export const CONFIRMATION_RESERVATION_WHATSAPP = '0811669805';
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


/** A5 portrait customer proof; A4 portrait complete ledger summary.
 * Pure byte generation; no financial or network mutation. */
export async function generatePaymentConfirmationPdf(data: PaymentConfirmation, logoPng: Uint8Array, fontBytes?: ConfirmationFontBytes, forceSummary = false) {
  const pdf = await PDFDocument.create();
  const presentation = confirmationReceiptPresentation(data);
  const summary = forceSummary || presentation.kind === 'SUMMARY';
  const titles = {
    CHECKIN:'BUKTI PEMBAYARAN CHECK-IN', BOOKING_FULL:'BUKTI BOOKING LUNAS',
    BOOKING_DP:'BUKTI PEMBAYARAN DP', BOOKING_SETTLEMENT:'BUKTI PELUNASAN BOOKING',
    BOOKING_PARTIAL:'BUKTI PEMBAYARAN BOOKING', SUMMARY:'RINGKASAN TRANSAKSI',
  } as const;
  const title = summary ? titles.SUMMARY : titles[presentation.kind];
  pdf.setTitle(title);pdf.setAuthor(data.business.name);
  pdf.setSubject(summary?'Ringkasan seluruh pembayaran; bukan penerimaan baru':'Bukti pembayaran tercatat');
  if(fontBytes)pdf.registerFontkit(fontkit);
  const [font,bold] = fontBytes ? await Promise.all([
    pdf.embedFont(fontBytes.regular,{subset:true}),pdf.embedFont(fontBytes.bold,{subset:true})
  ]) : await Promise.all([pdf.embedFont(StandardFonts.Helvetica),pdf.embedFont(StandardFonts.HelveticaBold)]);
  const logo=await pdf.embedPng(logoPng);
  const width=(summary?210:148)*72/25.4,height=(summary?297:210)*72/25.4;
  const x=summary?38:24,right=width-x,usable=right-x;
  const ink=rgb(.10,.10,.10),muted=rgb(.35,.35,.35),line=rgb(.84,.84,.84),white=rgb(1,1,1),accent=rgb(1/255,142/255,253/255);
  const money=(v:number)=>confirmationMoney(v).replace(/^Rp\s+/,'Rp');
  const when=(v:string)=>v==='Not available'?'—':v.replace(/ WIB$/,'').replace(', ','  ·  ').replace(/(\d{2}):(\d{2})/,'$1.$2')+' WIB';
  const clean=(v:string)=>v.replace(/[\r\n\t\u0000-\u001f]/g,' ');
  const charsets=new Map<PDFFont,Set<number>>();
  function wrap(value:string,maxWidth:number,size=9,f=font) {
    let current='';const lines:string[]=[];
    for(const ch of clean(value)){
      try{
        if(fontBytes){if(!charsets.has(f))charsets.set(f,new Set(f.getCharacterSet()));if(!charsets.get(f)!.has(ch.codePointAt(0)!))throw Error('font');}
        else f.encodeText(ch);
        if(current&&f.widthOfTextAtSize(current+ch,size)>maxWidth){lines.push(current);current='';}
        current+=ch;
      }catch{throw Error('Karakter dokumen belum didukung font PDF. Jangan mengganti nama tamu.');}
    }
    if(current||!lines.length)lines.push(current);
    return lines;
  }
  const pages:PDFPage[]=[];let page!:PDFPage;let y=0;
  const bodySize=summary?11:10, strongSize=summary?12:11, footerSize=summary?9.5:9;
  const footerLines=[
    ...wrap([data.business.address,data.business.city].filter(Boolean).join(', '),usable,footerSize),
    ...wrap(CONFIRMATION_WHATSAPP_LABEL+': '+CONFIRMATION_RESERVATION_WHATSAPP,usable,footerSize),
    ...wrap(CONFIRMATION_FEEDBACK_LABEL+': '+CONFIRMATION_EMAIL,usable,footerSize),
  ];
  const footerHeight=footerLines.length*11+30;
  if(footerHeight>height/3)throw Error('Kontak resmi terlalu panjang untuk dokumen.');
  const bottom=footerHeight+12;
  function center(value:string,at:number,size:number,f=font,color=ink){
    page.drawText(value,{x:(width-f.widthOfTextAtSize(value,size))/2,y:at,size,font:f,color});
  }
  function rule(at:number,color=line){page.drawLine({start:{x,y:at},end:{x:right,y:at},color,thickness:.65});}
  function next(){
    page=pdf.addPage([width,height]);pages.push(page);
    page.drawRectangle({x:0,y:0,width,height,color:white});
    const logoHeight=pages.length===1?(summary?58:50):29;const logoWidth=Math.min(usable,logoHeight*logo.width/logo.height);
    page.drawImage(logo,{x:(width-logoWidth)/2,y:height-15-logoHeight,width:logoWidth,height:logoHeight});
    y=height-15-logoHeight-14;
    const titleSize=summary?17:14;
    for(const t of wrap(title,usable,titleSize,bold)){center(t,y,titleSize,bold);y-=titleSize+3;}
    center(summary?'TRANSACTION SUMMARY':presentation.title,y,8,font,muted);y-=12;
    center('TRANSACTION ID: '+data.transactionNumber,y,10,bold);y-=14;
    if(pages.length>1){center('Lanjutan · '+pages.length,y,8,font,muted);y-=11;}
    rule(y,accent);y-=13;
  }
  const need=(h:number)=>{if(y-h<bottom)next();};
  function section(value:string){need(26);page.drawText(value,{x,y,size:bodySize,font:bold,color:ink});y-=5;rule(y);y-=11;}
  function row(label:string,value:string,emphasis=false,labelFraction=.40){
    const sz=emphasis?strongSize:bodySize,f=emphasis?bold:font;
    const step=summary?sz+2:12;
    const leftWidth=usable*labelFraction,rightWidth=usable-leftWidth-10;
    const labels=wrap(label,leftWidth,sz,f),values=wrap(value,rightWidth,sz,f);
    const count=Math.max(labels.length,values.length);
    for(let i=0;i<count;i++){
      need(step+1);
      if(labels[i])page.drawText(labels[i]!,{x,y,size:sz,font:f,color:emphasis?ink:muted});
      if(values[i])page.drawText(values[i]!,{x:right-f.widthOfTextAtSize(values[i]!,sz),y,size:sz,font:f,color:ink});
      y-=step;
    }
    y-=2;
  }
  next();
  const stayTimes=confirmationStayDisplayTimes(data.times);
  section('INFORMASI TAMU & MENGINAP');
  row('Nama lengkap',data.guest.name);
  if(data.guest.phone)row('No. WhatsApp',data.guest.phone);
  row('Kamar / Tipe',data.room.number+' / '+data.room.type);
  row('Paket',[data.package.code,data.package.name].filter(Boolean).join(' / '));
  row('Jumlah tamu',data.guests.total+' orang / +'+data.guests.extra+' tambahan');
  row(data.transactionStatus==='booking'?'Jadwal Check-in':'Check-in',when(stayTimes.checkIn));
  row(stayTimes.actualCheckOut ? 'Check-out Actual' : 'Check-out Due',when(stayTimes.checkOut));
  y-=4;
  section('RINCIAN PEMBAYARAN');
  row('Harga kamar',money(data.totals.room));
  if(data.totals.extraGuest>0)row('Extra guest',money(data.totals.extraGuest));
  if(data.charges?.roomTransfer>0)row('Room transfer',money(data.charges.roomTransfer));
  if(data.charges?.extend>0)row('Extend',money(data.charges.extend));
  if(data.charges?.overtime>0)row('Overtime',money(data.charges.overtime));
  row('Total tagihan',money(data.totals.bill),true);
  if(presentation.dp>0&&presentation.kind!=='BOOKING_FULL')row('DP tercatat',money(presentation.dp));
  if(presentation.dp>0&&presentation.other>0)row('Pembayaran lanjutan',money(presentation.other));
  if(data.totals.refunded>0){row('Penerimaan bruto',money(data.totals.grossPaid));row('Refund','-'+money(data.totals.refunded));}
  row('Total dibayar bersih',money(data.totals.netPaid),true);
  row('Remaining balance',money(data.totals.remaining),true);
  if(data.totals.credit>0)row('Kelebihan bayar',money(data.totals.credit));
  const status=data.totals.status==='PAID'?'LUNAS':data.totals.status==='PARTIALLY PAID'?'BELUM LUNAS':'BELUM DIBAYAR';
  need(28);rule(y);y-=14;
  row('STATUS PEMBAYARAN',status,true);
  y-=4;
  section('RIWAYAT PEMBAYARAN');
  if(!data.history.length)row('Belum ada pembayaran','—');
  for(const h of data.history){
    need(29);
    const label=h.type==='refund'?'Refund':h.kind==='Deposit (DP)'?(presentation.kind==='BOOKING_FULL'?'Pembayaran penuh':'DP'):h.chargeKind?h.kind:'Pembayaran';
    row(label+' / '+h.method,(h.type==='refund'?'-':'')+money(h.amount),false,.65);
    const dates=wrap(when(h.date)+'  |  Ref: '+h.id,usable,8.5);
    for(const t of dates){need(11);page.drawText(t,{x,y,size:8.5,font,color:muted});y-=11;}
    rule(y);y-=8;
  }
  const note=summary?'Ringkasan seluruh transaksi. Bukan bukti penerimaan uang baru.':presentation.note;
  for(const t of wrap(note,usable,8)){need(11);page.drawText(t,{x,y,size:8,font,color:muted});y-=11;}
  for(let i=0;i<pages.length;i++){
    page=pages[i]!;
    rule(footerHeight,accent);
    let fy=footerHeight-13;
    for(const t of footerLines){center(t,fy,footerSize,font,muted);fy-=11;}
    center('Dibuat: '+data.generatedAt,fy-2,7,font,muted);
    if(pages.length>1)center('Halaman '+(i+1)+' / '+pages.length,8,7,font,muted);
  }
  return pdf.save();
}

/** Local Blob download, no upload/public URL, print dialog or receipt/finance RPC. */
export function downloadConfirmationBytes(bytes: Uint8Array, data: PaymentConfirmation, forceSummary = false) {
  const blob = new Blob([new Uint8Array(bytes).buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = confirmationDownloadFilename(data, 'pdf', forceSummary);
  document.body.appendChild(anchor);
  try { anchor.click(); } finally { anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
}
