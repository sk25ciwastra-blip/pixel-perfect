import { confirmationLogoSize, CONFIRMATION_EMAIL, CONFIRMATION_RESERVATION_WHATSAPP, CONFIRMATION_WHATSAPP_LABEL, CONFIRMATION_FEEDBACK_LABEL } from './payment-confirmation-pdf';
import { paymentProofFilename } from './payment-confirmation-filename';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { PaymentConfirmation } from './payment-confirmation';
import { confirmationMoney, confirmationReceiptPresentation } from './payment-confirmation';
import type { ConfirmationPdfAssets } from './payment-confirmation-assets';

const labels: Record<string,string> = {
  extra_guest:'TAMBAH TAMU', overtime:'OVERTIME', extend:'EXTEND', room_transfer:'PINDAH KAMAR',
};

/** A historical payment record, NOT a reconstruction of the original invoice.
 * No old room, rate, guest count or outstanding balance inferred from today's state.
 * Two-method charge events can still be downloaded one payment at a time. */
export function selectHistoricalPayment(document: PaymentConfirmation, paymentId: string) {
  const matches = document.history.filter(p=>p.id===paymentId && p.type==='payment');
  const payment=matches[0];
  if(matches.length!==1 || !payment || !Number.isFinite(payment.amount) || payment.amount<=0)
    throw new Error('Pembayaran tidak ditemukan pada riwayat transaksi resmi.');
  const title=payment.chargeKind ? labels[payment.chargeKind] :
    document.origin==='WALK_IN' ? 'PEMBAYARAN CHECK-IN' :
    payment.kind==='Deposit (DP)' ? 'PEMBAYARAN BOOKING (DP)' :
    document.history.slice(0,document.history.indexOf(payment)).some(p=>p.type==='payment' && p.kind==='Deposit (DP)' && !p.chargeKind)
      ? 'PEMBAYARAN LANJUTAN BOOKING' : 'PEMBAYARAN BOOKING';
  if(!title)throw new Error('Jenis pembayaran belum didukung.');
  return {title,payment};
}

export function selectHistoricalPaymentGroup(data:PaymentConfirmation,selection:string|string[]) {
  const ids=typeof selection==='string'?[selection]:selection;
  if(ids.length<1||ids.length>2||new Set(ids).size!==ids.length)throw Error('Kelompok bukti pembayaran tidak valid.');
  const members=ids.map(id=>selectHistoricalPayment(data,id));
  const {title,payment}=members[0]!;
  const payments=members.map(m=>m.payment);
  if(members.some(m=>m.title!==title || m.payment.chargeEventId!==payment.chargeEventId || m.payment.kind!==payment.kind || m.payment.date!==payment.date || m.payment.servedBy!==payment.servedBy) || new Set(payments.map(p=>p.method)).size!==payments.length)throw Error('Komponen pembayaran tidak cocok.');
  return {title,payment,payments,total:payments.reduce((sum,p)=>sum+p.amount,0),ids};
}

export async function generateHistoricalPaymentPdf(data:PaymentConfirmation,paymentId:string|string[],assets:ConfirmationPdfAssets) {
  const {title,payment,payments,total}=selectHistoricalPaymentGroup(data,paymentId);
  const pdf=await PDFDocument.create();
  pdf.setTitle('Bukti '+title);pdf.setAuthor(data.business.name);
  if(assets.fontBytes)pdf.registerFontkit(fontkit);
  const regular=assets.fontBytes?await pdf.embedFont(assets.fontBytes.regular,{subset:true}):await pdf.embedFont(StandardFonts.Helvetica);
  const bold=assets.fontBytes?await pdf.embedFont(assets.fontBytes.bold,{subset:true}):await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo=await pdf.embedPng(assets.logoPng);
  const width=148*72/25.4,height=210*72/25.4,x=28,usable=width-2*x;
  const ink=rgb(.10,.10,.10),muted=rgb(.35,.35,.35),blue=rgb(1/255,142/255,253/255);
  const wrap=(value:string,font=regular,size=12)=>{
    const lines:string[]=[];let line='';
    for(const ch of value.replace(/[\r\n\t\u0000-\u001f]/g,' ')){
      if(font.widthOfTextAtSize(line+ch,size)>usable&&line){lines.push(line);line='';}
      line+=ch;
    }
    if(line)lines.push(line);return lines;
  };
  const page=pdf.addPage([width,height]);let y=height-13;
  const logoSize=confirmationLogoSize(logo);
  page.drawImage(logo,{x:(width-logoSize.width)/2,y:y-logoSize.height,...logoSize});y-=logoSize.height+18;
  const center=(value:string,size=12,font=regular,color=ink)=>{
    for(const line of wrap(value,font,size)){page.drawText(line,{x:(width-font.widthOfTextAtSize(line,size))/2,y,size,font,color});y-=size+5;}
  };
  const rule=()=>{y-=2;page.drawLine({start:{x,y},end:{x:width-x,y},color:rgb(.84,.84,.84),thickness:.6});y-=12;};
  const field=(label:string,value:string)=>{
    page.drawText(label,{x,y,size:10,font:regular,color:muted});y-=15;
    for(const line of wrap(value,bold,12)){page.drawText(line,{x,y,size:12,font:bold,color:ink});y-=15;}
    y-=4;
  };
  center('BUKTI '+title,14,bold,blue);
  center('Salinan riwayat pembayaran',10,regular,muted);
  rule();
  field('ID Transaksi',data.transactionNumber);
  if(payments.length===1) field('Referensi pembayaran',payment.id);
  field('Waktu pembayaran',payment.date);
  if(payments.length===1) field('Metode pembayaran',payment.method.toUpperCase());
  else for(const part of payments) field(part.method.toUpperCase(),confirmationMoney(part.amount));
  field('Dilayani oleh',payment.servedBy??'Belum tersedia');
  rule();
  center('NOMINAL TERCATAT',11,bold,muted);
  center(confirmationMoney(total).replace(/\s/g,' '),24,bold,blue);
  if(data.totals.refunded>0)center('Ada refund pada transaksi ini.',10,regular,muted);
  center('Bukan ringkasan tagihan atau saldo terkini.',10,regular,muted);
  rule();
  center(data.business.name,11,bold);
  center([data.business.address,data.business.city].filter(Boolean).join(', '),10,regular,muted);
  center(CONFIRMATION_WHATSAPP_LABEL+': '+CONFIRMATION_RESERVATION_WHATSAPP,10,regular,muted);
  center(CONFIRMATION_FEEDBACK_LABEL+': '+CONFIRMATION_EMAIL,10,regular,muted);
  if(y<12)throw Error('Informasi bukti terlalu panjang untuk A5.');
  return pdf.save();
}

export function saveHistoricalPaymentPdf(bytes:Uint8Array,data:PaymentConfirmation,paymentId:string|string[]) {
  const {payment,ids}=selectHistoricalPaymentGroup(data,paymentId);
  const prefixes:Record<string,string>={extra_guest:'EG',extend:'ET',overtime:'OT',room_transfer:'PINDAHKAMAR'};
  // A historical payment must not claim final settlement when the original
  // balance cannot be proven. Only a clean, unadjusted current ledger can
  // support those stronger labels; never infer from an adjusted room total.
  const kind=confirmationReceiptPresentation(data).kind;
  const main=data.history.filter(p=>p.type==='payment'&&!p.chargeKind);
  const last=main[main.length-1];
  const prefix=payment.chargeKind?prefixes[payment.chargeKind]!:
    data.origin==='WALK_IN'?'CI':
    kind==='BOOKING_FULL'?'BO-LUNAS':
    payment.kind==='Deposit (DP)'?'BO-DP':
    kind==='BOOKING_SETTLEMENT'&&last?.id!==undefined&&ids.includes(last.id)?'BO-PELUNASAN':'BO-SEBAGIAN';
  const filename=paymentProofFilename(data,prefix,'pdf',ids);
  const url=URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer],{type:'application/pdf'}));
  const anchor=document.createElement('a');anchor.href=url;
  anchor.download=filename;
  document.body.appendChild(anchor);
  try{anchor.click();}finally{anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
}
