import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { confirmationMoney, confirmationStayDisplayTimes, confirmationReceiptPresentation, type PaymentConfirmation } from './payment-confirmation';
import { confirmationDownloadFilename } from './payment-confirmation-filename';

// Exact bundled copy of the official public brand asset (Git blob 19fad2e474a0c947e8ff1e0d6ffa234cfe824375).
export const CONFIRMATION_LOGO = '/assets/email/b25-daily-weekly.png';
// Match the approved previous A4 summary at physical PDF size (points).
export const CONFIRMATION_LOGO_HEIGHT = 58;
export function confirmationLogoSize(image: {width:number;height:number}) {
  return {width: CONFIRMATION_LOGO_HEIGHT * image.width / image.height, height: CONFIRMATION_LOGO_HEIGHT};
}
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


/** A4 landscape customer proof and complete ledger summary.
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
  const width=297*72/25.4,height=210*72/25.4;
  const x=30,right=width-x,usable=right-x;
  const gutter=30,columnWidth=(usable-gutter)/2;
  let blockX=x,blockRight=x+columnWidth;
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
  const pages:PDFPage[]=[];const starts:number[]=[];let page!:PDFPage;let y=0,pageIndex=-1;
  const bodySize=14, strongSize=15, footerSize=12;
  const footerLines=[
    ...wrap([data.business.address,data.business.city].filter(Boolean).join(', '),usable,footerSize),
    ...wrap(CONFIRMATION_WHATSAPP_LABEL+': '+CONFIRMATION_RESERVATION_WHATSAPP,usable,footerSize),
    ...wrap(CONFIRMATION_FEEDBACK_LABEL+': '+CONFIRMATION_EMAIL,usable,footerSize),
  ];
  const footerHeight=footerLines.length*14+29;
  if(footerHeight>height/3)throw Error('Kontak resmi terlalu panjang untuk dokumen.');
  const bottom=footerHeight+12;
  function center(value:string,at:number,size:number,f=font,color=ink){
    page.drawText(value,{x:(width-f.widthOfTextAtSize(value,size))/2,y:at,size,font:f,color});
  }
  function rule(at:number,color=line){page.drawLine({start:{x,y:at},end:{x:right,y:at},color,thickness:.65});}
  function selectPage(index:number){
    pageIndex=index;
    if(pages[index]){
      page=pages[index]!;
      y=starts[index]!;
      return;
    }
    page=pdf.addPage([width,height]);pages.push(page);
    page.drawRectangle({x:0,y:0,width,height,color:white});
    // Use horizontal space instead of stacking the header; the logo stays the
    // exact physical size used by portrait proofs and the previous summary.
    const logoSize=confirmationLogoSize(logo);
    page.drawImage(logo,{x,y:height-13-logoSize.height,...logoSize});
    const headerWidth=usable-logoSize.width-30;
    const titleSize=20;
    const heading=(value:string,at:number,size:number,f=bold,color=ink)=>{
      const lines=wrap(value,headerWidth,size,f);
      for(const line of lines){page.drawText(line,{x:right-f.widthOfTextAtSize(line,size),y:at,size,font:f,color});at-=size+3;}
      return at;
    };
    y=heading(title,height-30,titleSize);
    y=heading(summary?'TRANSACTION SUMMARY':presentation.title,y,11,font,muted);
    y=heading('TRANSACTION ID: '+data.transactionNumber,y,12);
    y=Math.min(y,height-13-logoSize.height)-6;
    if(index>0){center('Lanjutan · '+(index+1),y,11,font,muted);y-=15;}
    rule(y,accent);y-=17;starts[index]=y;
  }
  function next(){selectPage(pageIndex+1);}
  const need=(h:number)=>{if(y-h<bottom)next();};
  function section(value:string){
    need(30);
    page.drawText(value,{x:blockX,y,size:14,font:bold,color:ink});
    y-=6;
    page.drawLine({start:{x:blockX,y},end:{x:blockRight,y},color:line,thickness:.65});
    y-=14;
  }
  function row(label:string,value:string,emphasis=false,labelFraction=.45){
    const sz=emphasis?strongSize:bodySize,f=emphasis?bold:font;
    const step=sz+3,blockWidth=blockRight-blockX;
    const leftWidth=blockWidth*labelFraction,rightWidth=blockWidth-leftWidth-10;
    const labels=wrap(label,leftWidth,sz,f),values=wrap(value,rightWidth,sz,f);
    const count=Math.max(labels.length,values.length);
    for(let i=0;i<count;i++){
      need(step+1);
      if(labels[i])page.drawText(labels[i]!,{x:blockX,y,size:sz,font:f,color:emphasis?ink:muted});
      if(values[i])page.drawText(values[i]!,{x:blockRight-f.widthOfTextAtSize(values[i]!,sz),y,size:sz,font:f,color:ink});
      y-=step;
    }
    y-=1;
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
  const leftEnd={index:pageIndex,y};
  selectPage(0);blockX=x+columnWidth+gutter;blockRight=right;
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
  need(30);page.drawLine({start:{x:blockX,y},end:{x:blockRight,y},color:line,thickness:.65});y-=14;
  row('STATUS PEMBAYARAN',status,true);
  const rightEnd={index:pageIndex,y};
  const end=leftEnd.index>rightEnd.index?leftEnd:rightEnd.index>leftEnd.index?rightEnd:{index:leftEnd.index,y:Math.min(leftEnd.y,rightEnd.y)};
  selectPage(end.index);y=end.y-13;blockX=x;blockRight=right;
  section('RIWAYAT PEMBAYARAN');
  if(!data.history.length)row('Belum ada pembayaran','—');
  for(const h of data.history){
    const label=h.type==='refund'?'Refund':h.kind==='Deposit (DP)'?(presentation.kind==='BOOKING_FULL'?'Pembayaran penuh':'DP'):h.chargeKind?h.kind:'Pembayaran';
    const description=label+' / '+h.method;
    const amount=(h.type==='refund'?'-':'')+money(h.amount);
    const detail=when(h.date)+'  |  Ref: '+h.id;
    const descLines=wrap(description,usable*.29,13,bold);
    const detailLines=wrap(detail,usable*.49,12);
    const amountLines=wrap(amount,usable*.19,14,bold);
    const count=Math.max(descLines.length,detailLines.length,amountLines.length);
    need(count*16+8);
    for(let j=0;j<count;j++){
      need(18);
      if(descLines[j])page.drawText(descLines[j]!,{x,y,size:13,font:bold,color:ink});
      if(detailLines[j])page.drawText(detailLines[j]!,{x:x+usable*.30,y,size:12,font,color:muted});
      if(amountLines[j])page.drawText(amountLines[j]!,{x:right-bold.widthOfTextAtSize(amountLines[j]!,14),y,size:14,font:bold,color:ink});
      y-=16;
    }
    rule(y+3);y-=7;
  }
  const note=summary?'Ringkasan seluruh transaksi. Bukan bukti penerimaan uang baru.':presentation.note;
  for(const t of wrap(note,usable,11)){need(14);page.drawText(t,{x,y,size:11,font,color:muted});y-=14;}
  for(let i=0;i<pages.length;i++){
    page=pages[i]!;
    rule(footerHeight,accent);
    let fy=footerHeight-13;
    for(const t of footerLines){center(t,fy,footerSize,font,muted);fy-=14;}
    center('Dibuat: '+data.generatedAt,fy-2,9,font,muted);
    if(pages.length>1)center('Halaman '+(i+1)+' / '+pages.length,8,9,font,muted);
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
