import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { confirmationMoney, confirmationStayDisplayTimes, confirmationReceiptPresentation, type PaymentConfirmation } from './payment-confirmation';
import { confirmationDownloadFilename } from './payment-confirmation-filename';
import { generateMasterPrimaryPdf, masterWibParts, masterWibTimestamp, MASTER_A5_LANDSCAPE } from './payment-proof-master-a5';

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
export const CONFIRMATION_RESERVATION_WHATSAPP = '+62811669805';
export const CONFIRMATION_WHATSAPP_LABEL = 'Reservasi & Informasi';
export const CONFIRMATION_FEEDBACK_LABEL = 'Kritik & Saran';

export type ConfirmationFontBytes = { serif: Uint8Array; regular: Uint8Array; medium: Uint8Array; bold: Uint8Array; italic: Uint8Array; script: Uint8Array; termsItalic?: Uint8Array; termsBoldItalic?: Uint8Array };
export type ConfirmationFontUrls = Record<Exclude<keyof ConfirmationFontBytes,'termsItalic'|'termsBoldItalic'>,string> & Partial<Record<'termsItalic'|'termsBoldItalic',string>>;
export const CONFIRMATION_FONTS: ConfirmationFontUrls = {
  serif: '/fonts/pdf/merriweather-latin-900-normal.ttf',
  regular: '/fonts/pdf/roboto-latin-400-normal.ttf',
  medium: '/fonts/pdf/roboto-latin-500-normal.ttf',
  bold: '/fonts/pdf/roboto-latin-700-normal.ttf',
  italic: '/fonts/pdf/roboto-latin-400-italic.ttf',
  script: '/fonts/pdf/great-vibes-latin-400-normal.ttf',
  termsItalic: '/fonts/pdf/Lato-Italic.ttf',
  termsBoldItalic: '/fonts/pdf/Lato-BoldItalic.ttf',
};


/** A5 master proof and paginated A5 ledger summary.
 * Pure byte generation; no financial or network mutation. */
export async function generatePaymentConfirmationPdf(data: PaymentConfirmation, logoPng: Uint8Array, fontBytes?: ConfirmationFontBytes, forceSummary = false) {
  const pdf = await PDFDocument.create();
  const presentation = confirmationReceiptPresentation(data);
  if(!forceSummary && presentation.kind!=='SUMMARY') {
    const compact=await generateMasterPrimaryPdf(data,logoPng,fontBytes);
    if(compact)return compact;
  }
  const summary = forceSummary || presentation.kind === 'SUMMARY' || data.history.length>8;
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
  // Use the established full-ledger logical grid, on the exact approved A5 paper.
  // Every coordinate and font is scaled together; long histories still paginate.
  const [pageWidth,pageHeight]=MASTER_A5_LANDSCAPE;
  const scale=pageWidth/(297*72/25.4);
  const width=pageWidth/scale,height=pageHeight/scale;
  const x=30,right=width-x,usable=right-x;
  const ink=rgb(.125,.145,.169),muted=rgb(.337,.38,.431),line=rgb(.816,.851,.886),white=rgb(1,1,1),accent=rgb(.027,.365,.663),pale=rgb(.918,.941,.961),cyan=rgb(.082,.604,.906),paidRed=rgb(.886,.149,.212);
  const money=(v:number)=>confirmationMoney(v).replace(/^Rp\s+/,'Rp');
  const when=(v:string)=>v==='Not available'?'—':masterWibTimestamp(v);
  const clean=(v:string)=>v.replace(/[\r\n\t\u0000-\u001f]/g,' ');
  const charsets=new Map<PDFFont,Set<number>>();
  function wrap(value:string,maxWidth:number,size:number,f=font){
    const lines:string[]=[];let current='';
    for(const ch of clean(value)){
      try{
        if(fontBytes){if(!charsets.has(f))charsets.set(f,new Set(f.getCharacterSet()));if(!charsets.get(f)!.has(ch.codePointAt(0)!))throw Error('font');}
        else f.encodeText(ch);
        if(current&&f.widthOfTextAtSize(current+ch,size)>maxWidth){lines.push(current);current='';}
        current+=ch;
      }catch{throw Error('Karakter dokumen belum didukung font PDF. Jangan mengganti nama tamu.');}
    }
    if(current||!lines.length)lines.push(current);return lines;
  }
  const pages:PDFPage[]=[];let page!:PDFPage;let y=0;
  const bottom=56;
  function draw(t:string,px:number,py:number,size=12,f=font,color=ink){page.drawText(t,{x:px*scale,y:py*scale,size:size*scale,font:f,color});}
  function rect(px:number,py:number,w:number,h:number,fill=white,stroke=line){page.drawRectangle({x:px*scale,y:py*scale,width:w*scale,height:h*scale,color:fill,borderColor:stroke,borderWidth:.6*scale});}
  function rule(at:number,color=line){page.drawLine({start:{x:x*scale,y:at*scale},end:{x:right*scale,y:at*scale},color,thickness:.65*scale});}
  const status=data.totals.status==='PAID'?'LUNAS':data.totals.status==='PARTIALLY PAID'?'BELUM LUNAS':'BELUM DIBAYAR';
  const codes={CHECKIN:'CI',BOOKING_FULL:'BO-LUNAS',BOOKING_DP:'BO-DP',BOOKING_SETTLEMENT:'BO-PELUNASAN',BOOKING_PARTIAL:'BO-SEBAGIAN',SUMMARY:'RINGKASAN'} as const;
  const kind=summary?'SUMMARY':presentation.kind;
  function next(){
    page=pdf.addPage([pageWidth,pageHeight]);pages.push(page);
    page.drawRectangle({x:0,y:0,width:pageWidth,height:pageHeight,color:white});
    const logoSize=confirmationLogoSize(logo),logoHeight=48*scale;
    page.drawImage(logo,{x:x*scale,y:(height-13)*scale-logoHeight,width:logoHeight*logoSize.width/logoSize.height,height:logoHeight});
    const idW=285,idX=right-idW;
    rect(idX,height-65,idW,42);
    draw('ID TRANSAKSI / TRANSACTION ID',idX+12,height-37,9,font,muted);
    draw(data.transactionNumber,idX+12,height-54,13,bold);
    const code=codes[kind],codeW=bold.widthOfTextAtSize(code,10)+18;
    page.drawRectangle({x:(right-codeW-9)*scale,y:(height-55)*scale,width:codeW*scale,height:22*scale,color:accent});
    draw(code,right-codeW,height-48,10,bold,white);
    y=height-69;rule(y);y-=22;
    draw(title,x,y,19,bold);
    const subtitle=summary?'TRANSACTION SUMMARY':presentation.title;
    draw(subtitle,right-font.widthOfTextAtSize(subtitle,9),y,9,font,muted);
    y-=15;
    if(pages.length>1){draw('Lanjutan · '+pages.length,x,y,10,font,muted);y-=15;}
  }
  function need(h:number){if(y-h<bottom)next();}
  function section(t:string){need(46);rect(x,y-23,usable,23,pale);draw(t,x+11,y-15,12,bold,accent);y-=23;}
  // Equal grid cells, fixed type size, continuation pages for extreme inputs.
  function guestRow(fields:[string,string][],timeRow=false){
    const cellW=usable/fields.length;
    const blocks=fields.map(([k,v])=>{
      const parts=timeRow?masterWibParts(v):null;
      const dateLines=parts?.time?wrap(parts.date,cellW-22,12,bold):null;
      const timeLines=parts?.time?wrap(parts.time,cellW-22,12,bold):[];
      return {k,lines:dateLines?[...dateLines,...timeLines]:wrap(v,cellW-22,12,bold),timeStart:dateLines?.length??Infinity};
    });
    const count=Math.max(...blocks.map(b=>b.lines.length));
    let offset=0;
    while(offset<count){
      need(35);
      const take=Math.max(1,Math.min(count-offset,Math.floor((y-bottom-18)/15)));
      const h=18+take*15;
      blocks.forEach((b,i)=>{
        const px=x+i*cellW;rect(px,y-h,cellW,h);
        draw(b.k,px+11,y-11,9,font,muted);
        b.lines.slice(offset,offset+take).forEach((v,j)=>draw(v,px+11,y-25-j*15,12,bold,offset+j>=b.timeStart?cyan:ink));
      });y-=h;offset+=take;
    }
  }
  next();
  const stayTimes=confirmationStayDisplayTimes(data.times);
  // Ordinary summaries reuse the approved side-by-side guest/stay form. Long
  // values fall back to the paginated grid, never truncating guest information.
  type PanelFields=[string,string][];
  const guestRows:PanelFields[]=[
    [['Nama Tamu',data.guest.name],['No. WhatsApp',data.guest.phone??'Tidak tersedia']],
    [['Alamat Tamu',data.guest.address||'Tidak tersedia']],
    [['Jumlah Tamu',data.guests.total+' Orang'],['Tamu Tambahan',data.guests.extra+' Orang']],
  ];
  const stayRows:PanelFields[]=[
    [['Tipe Kamar',data.room.type],['No. Kamar',data.room.number]],
    [['Paket',data.package.name],['Season',data.season??'Tidak tersedia']],
    [[data.transactionStatus==='booking'?'Jadwal Check-in':'Check-in',stayTimes.checkIn==='Not available'?'—':stayTimes.checkIn],[stayTimes.actualCheckOut ? 'Check-out Aktual (Check-out Actual)' : 'Batas Check-out (Check-out Due)',stayTimes.checkOut==='Not available'?'—':stayTimes.checkOut]],
  ];
  const gap=8, leftW=usable*.44, stayX=x+leftW+gap, stayW=usable-leftW-gap;
  function compactBlocks(fields:PanelFields,w:number,timeRow=false){
    const cw=w/fields.length;
    return fields.map(([label,value])=>{
      const dt=timeRow?masterWibParts(value):null;
      const dates=dt?.time?wrap(dt.date,cw-16,12,bold):null;
      const lines=dates?[...dates,...wrap(dt!.time,cw-16,15,bold)]:wrap(value,cw-16,12,bold);
      return {label,lines,cw,timeStart:dates?.length??Infinity};
    });
  }
  const compactRows=guestRows.map((fields,i)=>{
    const left=compactBlocks(fields,leftW),right=compactBlocks(stayRows[i]!,stayW,i===2);
    const maxLines=Math.max(...[...left,...right].map(b=>b.lines.length));
    return {left,right,h:18+maxLines*15+(i===2?3:0),valid:[...left,...right].every(b=>font.widthOfTextAtSize(b.label,9)<=b.cw-16)};
  });
  const compactH=23+compactRows.reduce((n,r)=>n+r.h,0);
  if(compactH<=165&&compactRows.every(r=>r.valid)&&y-compactH>=bottom){
    rect(x,y-23,leftW,23,pale);draw('Informasi Tamu',x+10,y-15,12,bold,accent);
    rect(stayX,y-23,stayW,23,pale);draw('Informasi Menginap',stayX+10,y-15,12,bold,accent);y-=23;
    for(const row of compactRows){
      for(const [blocks,start] of [[row.left,x],[row.right,stayX]] as const){
        blocks.forEach((b,i)=>{
          const px=start+i*b.cw;rect(px,y-row.h,b.cw,row.h);
          draw(b.label,px+8,y-11,9,font,muted);
          b.lines.forEach((v,j)=>draw(v,px+8,y-25-j*15,j>=b.timeStart?15:12,bold,j>=b.timeStart?cyan:ink));
        });
      }
      y-=row.h;
    }
  }else{
    section('Informasi Tamu');
    guestRow([['Nama Tamu',data.guest.name],['No. WhatsApp',data.guest.phone??'Tidak tersedia'],['Jumlah Tamu',data.guests.total+' Orang'],['Tamu Tambahan',data.guests.extra+' Orang']]);
    guestRow([['Alamat Tamu',data.guest.address||'Tidak tersedia']]);
    y-=5;
    section('Informasi Menginap');
    guestRow([['Tipe Kamar',data.room.type],['No. Kamar',data.room.number],['Paket',data.package.name],['Season',data.season??'Tidak tersedia']]);
    guestRow([[data.transactionStatus==='booking'?'Jadwal Check-in':'Check-in',stayTimes.checkIn==='Not available'?'—':stayTimes.checkIn],[stayTimes.actualCheckOut ? 'Check-out Aktual (Check-out Actual)' : 'Batas Check-out (Check-out Due)',stayTimes.checkOut==='Not available'?'—':stayTimes.checkOut]],true);
  }
  y-=7;
  section('Detail Pembayaran');
  const cols=[.19,.245,.115,.25,.20],starts=cols.map((_,i)=>x+usable*cols.slice(0,i).reduce((s,n)=>s+n,0));
  const widths=cols.map(v=>v*usable);
  function tableHeader(){
    need(22);rect(x,y-21,usable,21,pale);
    ['Jenis','Waktu Pembayaran','Metode','Dilayani oleh','Jumlah'].forEach((t,i)=>draw(t,starts[i]!+8,y-14,10,bold));y-=21;
  }
  tableHeader();
  for(const h of data.history){
    const label=h.type==='refund'?'Refund':h.kind==='Deposit (DP)'?(kind==='BOOKING_FULL'?'Booking Lunas':'Booking DP'):h.chargeKind?h.kind:kind==='CHECKIN'?'Check-in':kind==='BOOKING_SETTLEMENT'?'Pelunasan Booking':'Pembayaran';
    const values=[label,when(h.date),h.method.toUpperCase(),h.type==='refund'?'—':h.servedBy??'Belum tersedia',(h.type==='refund'?'-':'')+money(h.amount)];
    const lines=values.map((t,i)=>wrap(t,widths[i]!-16,11,i===4?bold:font));
    const count=Math.max(...lines.map(l=>l.length));
    let offset=0;
    while(offset<count){
      if(y-24<bottom){next();section('Detail Pembayaran · Lanjutan');tableHeader();}
      const take=Math.max(1,Math.min(count-offset,Math.floor((y-bottom-6)/14)));
      const hgt=take*14+6;rect(x,y-hgt,usable,hgt);
      lines.forEach((ls,i)=>ls.slice(offset,offset+take).forEach((t,j)=>{const f=i===4?bold:font;draw(t,i===4?right-8-f.widthOfTextAtSize(t,11):starts[i]!+8,y-13-j*14,11,f);}));
      y-=hgt;offset+=take;
    }
  }
  if(!data.history.length){need(23);rect(x,y-23,usable,23);draw('Belum ada pembayaran',x+10,y-15,11);y-=23;}
  y-=9;
  const charges:[string,number][]=[['Harga kamar',data.totals.room]];
  if(data.totals.extraGuest>0)charges.push(['Extra guest / Tamu tambahan',data.totals.extraGuest]);
  if(data.charges?.roomTransfer>0)charges.push(['Room transfer / Pindah kamar',data.charges.roomTransfer]);
  if(data.charges?.extend>0)charges.push(['Extend',data.charges.extend]);
  if(data.charges?.overtime>0)charges.push(['Overtime',data.charges.overtime]);
  const totals:[string,number][]=[['Total Tagihan',data.totals.bill]];
  if(presentation.dp>0&&kind!=='BOOKING_FULL')totals.push(['DP Diterima',presentation.dp]);
  if(presentation.dp>0&&presentation.other>0)totals.push(['Pelunasan / Pembayaran lanjutan',presentation.other]);
  if(data.totals.refunded>0)totals.push(['Refund',-data.totals.refunded]);
  if(data.totals.credit>0)totals.push(['Kelebihan bayar',data.totals.credit]);
  const rows=Math.max(charges.length,totals.length);
  const totalH=rows*12+10;
  need(totalH+44+(summary?13:0));
  rect(x,y-totalH,usable,totalH);
  for(let i=0;i<rows;i++){
    const at=y-11-i*12;
    for(const [entry,px,rpx] of [[charges[i],x+11,x+usable/2-15],[totals[i],x+usable/2+12,right-11]] as const){
      if(entry){draw(entry[0],px,at,10,font,muted);const m=money(entry[1]);draw(m,rpx-bold.widthOfTextAtSize(m,11),at,11,bold);}
    }
  }
  y-=totalH;
  const paid=kind==='BOOKING_DP'?'DP Diterima':kind==='BOOKING_SETTLEMENT'?'Total Pembayaran Diterima':'Total Dibayar';
  rect(x,y-44,usable,44,pale);
  draw(paid,x+12,y-16,11,bold,accent);
  draw(money(data.totals.netPaid),x+12,y-35,19,bold,accent);
  const rem=money(data.totals.remaining);
  const remainLabel=data.totals.remaining>0?'Sisa Pelunasan / Remaining balance':'Sisa Tagihan / Remaining balance';
  draw(remainLabel,right-12-font.widthOfTextAtSize(remainLabel,10),y-14,10,font,muted);
  draw(rem,right-12-bold.widthOfTextAtSize(rem,19),y-35,19,bold);
  const stampColor=data.totals.status==='PAID'?paidRed:accent;
  const statusW=Math.max(110,bold.widthOfTextAtSize(status,13)+20),statusLeft=x+usable*.49-statusW/2;
  rect(statusLeft,y-36,statusW,28,white,stampColor);
  rect(statusLeft+2,y-34,statusW-4,24,white,stampColor);
  draw(status,statusLeft+(statusW-bold.widthOfTextAtSize(status,13))/2,y-26,13,bold,stampColor);y-=44;
  // Keep the summary disclaimer with its totals, not on an isolated page.
  if(summary){draw('Ringkasan seluruh transaksi. Bukan bukti penerimaan uang baru.',x,y-10,9,font,muted);y-=13;}
  // Payment references are retained in the document, on continuation pages when required.
  const refs=data.history.map(h=>h.id).join(' / ');
  if(refs){const lines=wrap('Ref: '+refs,usable,8);for(const t of lines){need(12);draw(t,x,y-10,8,font,muted);y-=12;}}
  for(let i=0;i<pages.length;i++){
    page=pages[i]!;rule(51,accent);
    const fields: [string,string][]=[['Alamat','Jl. Baturaden Raya No. 25, Ciwastra - Kota Bandung'],[CONFIRMATION_WHATSAPP_LABEL,CONFIRMATION_RESERVATION_WHATSAPP],[CONFIRMATION_FEEDBACK_LABEL,CONFIRMATION_EMAIL]];
    const fw=usable/3;
    fields.forEach(([label,value],j)=>{
      const px=x+j*fw+8;draw(label,px,38,9,font,muted);
      const ls=wrap(value,fw-16,10,bold);
      if(ls.length>3)throw Error('Kontak resmi terlalu panjang.');
      ls.forEach((t,k)=>draw(t,px,25-k*11,10,bold));
      if(j>0)page.drawLine({start:{x:(px-9)*scale,y:16*scale},end:{x:(px-9)*scale,y:44*scale},color:line,thickness:.6*scale});
    });
    draw('Dibuat: '+masterWibTimestamp(data.generatedAt),x,7,8,font,muted);
    if(pages.length>1)draw('Halaman '+(i+1)+' / '+pages.length,right-80,7,8,font,muted);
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
