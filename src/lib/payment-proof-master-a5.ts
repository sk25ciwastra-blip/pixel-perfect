import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import type { PDFFont, PDFPage, RGB } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { ConfirmationFontBytes } from './payment-confirmation-pdf';
import { confirmationReceiptPresentation, confirmationStayDisplayTimes, confirmationMoney, type PaymentConfirmation } from './payment-confirmation';

export const MASTER_STAMP_COLORS={LUNAS:'#E32636',DP:'#B86B0B'} as const;
export const MASTER_A5_LANDSCAPE=[210*72/25.4,148*72/25.4] as const;
export const MASTER_A5_PORTRAIT=[148*72/25.4,210*72/25.4] as const;
const color=(hex:string)=>rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255);
const ink=color('#20252B'),muted=color('#56616E'),blue=color('#075DA9'),cyan=color('#159AE7'),line=color('#D0D9E2'),pale=color('#EAF0F5'),white=rgb(1,1,1);
const money=(v:number)=>confirmationMoney(v).replace(/^Rp\s*/,'Rp');
const optionalMoney=(v:number)=>v===0?'-':money(v);
const clean=(s:string)=>s.replace(/[\r\n\t\u0000-\u001f]+/g,' ').trim()||'-';
const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const indoMonths=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const days=['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
/** Existing confirmationDate returns a WIB-local en-GB string, not UTC. */
export function masterWibParts(value:string) {
  const match=/^(\d{1,2}) ([A-Za-z]{3}) (\d{4}),? (\d{2})[:.](\d{2}) WIB$/.exec(value);
  if(!match)return {date:value==='Not available'?'-':value,time:''};
  const month=months.indexOf(match[2]!);
  if(month<0)return {date:value,time:''};
  const day=Number(match[1]),year=Number(match[3]),weekday=new Date(Date.UTC(year,month,day)).getUTCDay();
  return {date:days[weekday]+', '+String(day).padStart(2,'0')+' '+indoMonths[month]+' '+year,time:match[4]+'.'+match[5]+' WIB'};
}
export function masterWibTimestamp(value:string){const p=masterWibParts(value);return p.date+(p.time?', '+p.time:'');}
export function masterDateFromIso(value:string){return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value))+' WIB';}
type History=PaymentConfirmation['history'][number];
export function masterPaymentMethods(history:History[]){
  const groups=new Map<string,number>();
  for(const p of history){if(p.type!=='payment')continue;const method=p.method.toUpperCase();groups.set(method,(groups.get(method)??0)+p.amount);}
  return [...groups.entries()];
}
export function masterServedBy(history:History[]){
  const staff=[...new Set(history.filter(p=>p.type==='payment').map(p=>p.servedBy??'Belum tersedia'))];
  if(staff.length<=1)return staff[0]??'-';
  return [...new Set(history.filter(p=>p.type==='payment').map(p=>p.method.toUpperCase()+': '+(p.servedBy??'Belum tersedia')))].join(' / ');
}
class MasterOverflow extends Error {}
type Fonts={regular:PDFFont;bold:PDFFont;italic:PDFFont;boldItalic:PDFFont;serif:PDFFont};
async function makeDocument(logoPng:Uint8Array,bytes:ConfirmationFontBytes|undefined,portrait:boolean,title:string,author:string){
  const pdf=await PDFDocument.create();pdf.setTitle(title);pdf.setAuthor(author);
  if(bytes)pdf.registerFontkit(fontkit);
  const embed=(key:'regular'|'bold'|'italic'|'serif',fallback:StandardFonts)=>bytes?pdf.embedFont(bytes[key],{subset:true}):pdf.embedFont(fallback);
  const [regular,bold,italic,serif,boldItalic]=await Promise.all([
    embed('regular',StandardFonts.Helvetica),embed('bold',StandardFonts.HelveticaBold),
    bytes?.termsItalic?pdf.embedFont(bytes.termsItalic,{subset:true}):embed('italic',StandardFonts.HelveticaOblique),embed('serif',StandardFonts.TimesRomanBold),
    bytes?.termsBoldItalic?pdf.embedFont(bytes.termsBoldItalic,{subset:true}):pdf.embedFont(StandardFonts.HelveticaBoldOblique),
  ]);
  const [width,height]=portrait?MASTER_A5_PORTRAIT:MASTER_A5_LANDSCAPE;
  const page=pdf.addPage([width,height]);const logo=await pdf.embedPng(logoPng);
  return {pdf,page,logo,width,height,fonts:{regular,bold,italic,serif,boldItalic}};
}
function drawing(page:PDFPage,width:number,height:number,fonts:Fonts){
  const {regular,bold,italic,boldItalic,serif}=fonts;
  const x=20,right=width-20,usable=right-x;
  const measure=(s:string,size:number,f:PDFFont=regular)=>{try{return f.widthOfTextAtSize(s,size);}catch{throw Error('Karakter dokumen belum didukung font PDF. Jangan mengganti nama tamu.');}};
  function fit(s:string,w:number,size:number,f:PDFFont=regular,min=6){while(size>min&&measure(s,size,f)>w)size-=.2;if(measure(s,size,f)>w)throw new MasterOverflow('Teks terlalu panjang untuk A5.');return size;}
  function text(s:string,px:number,top:number,size=8,f=regular,c=ink){s=clean(s);measure(s,size,f);page.drawText(s,{x:px,y:height-top-size*.85,size,font:f,color:c});}
  function rightText(s:string,px:number,top:number,size=8,f=bold,c=ink){text(s,px-measure(clean(s),size,f),top,size,f,c);}
  function box(px:number,top:number,w:number,h:number,fill=white){page.drawRectangle({x:px,y:height-top-h,width:w,height:h,color:fill,borderColor:line,borderWidth:.4});}
  function rule(x1:number,t1:number,x2:number,t2:number,c=line,thickness=.4){page.drawLine({start:{x:x1,y:height-t1},end:{x:x2,y:height-t2},color:c,thickness});}
  function wrap(s:string,w:number,size:number,f=regular){const result:string[]=[];let part='';for(const ch of clean(s)){if(part&&measure(part+ch,size,f)>w){result.push(part.trimEnd());part='';}part+=ch;}if(part)result.push(part.trimEnd());return result;}
  function section(title:string,px:number,top:number,w:number,h=14){box(px,top,w,h,pale);text(title,px+6,top+3,9,bold,blue);}
  function cell(label:string,value:string,px:number,top:number,w:number,h:number,size=8.8){
    box(px,top,w,h);text(label,px+6,top+3,6.7,regular,muted);
    const lines=wrap(value,w-12,size,bold);
    if(lines.length*size*1.14>h-11){text(value,px+6,top+12,fit(clean(value),w-12,size,bold,6.5),bold);return;}
    lines.forEach((v,i)=>text(v,px+6,top+12+i*size*1.14,size,bold));
  }
  function clock(px:number,top:number,r=4.6){
    page.drawCircle({x:px+r,y:height-top-r,size:r,borderColor:cyan,borderWidth:.85});
    rule(px+r,top+2,px+r,top+r,cyan,.85);rule(px+r,top+r,px+r+2.6,top+r+1.7,cyan,.85);
  }
  function timeCell(label:string,value:string,px:number,top:number,w:number,h:number){
    box(px,top,w,h);text(label,px+6,top+4,fit(label,w-12,7,regular),regular,muted);
    const dt=masterWibParts(value);text(dt.date,px+6,top+14,fit(dt.date,w-12,8,regular),regular);
    if(dt.time){clock(px+6,top+25);text(dt.time,px+18,top+24,fit(dt.time,w-24,14,bold,9),bold,cyan);}
  }
  function header(logo:{width:number;height:number},image:Parameters<PDFPage['drawImage']>[0],id:string,code:string,title:string,subtitle:string){
    const lh=height>500?35:34,lw=lh*logo.width/logo.height;
    page.drawImage(image,{x,y:height-9-lh,width:lw,height:lh});
    const idW=width>500?194:164,px=right-idW;
    box(px,10,idW,29);text('ID TRANSAKSI / TRANSACTION ID',px+7,14,6.1,regular,muted);
    const cw=measure(code,7,bold)+12;
    page.drawRectangle({x:right-cw-5,y:height-32,width:cw,height:16,color:blue});
    text(code,right-cw+1,20,7,bold,white);
    text(id,px+7,24,fit(id,idW-cw-16,9,bold),bold);
    rule(x,49,right,49);
    text(title,x,53,fit(title,usable,12,bold,9),bold);
    if(subtitle&&width>500){const sw=measure(subtitle,6.2,regular);if(measure(title,12,bold)+sw+10<usable)rightText(subtitle,right,57,6.2,regular,muted);}
  }
  function table(rows:{label:string;value:string;emphasis?:boolean;blue?:boolean}[],top:number,rowHeight:number){
    section('Detail Pembayaran',x,top,usable);top+=14;
    const valueX=right-usable*.225;
    box(x,top,usable,12,pale);text('Keterangan',x+6,top+2.5,7,bold);rightText('Jumlah',right-6,top+2.5,7,bold);rule(valueX,top,valueX,top+12);top+=12;
    for(const row of rows){
      box(x,top,usable,rowHeight,row.emphasis?pale:white);rule(valueX,top,valueX,top+rowHeight);
      const f=row.emphasis?bold:regular;const c=row.blue?blue:ink;
      text(row.label,x+6,top+2.4,fit(row.label,valueX-x-12,8.1,f),f,c);
      rightText(row.value,right-6,top+2.4,fit(row.value,right-valueX-12,8.6,bold),bold,c);
      top+=rowHeight;
    }return top;
  }
  /** Double border, serif title and solid contrasting bottom strip. Rotated 7 degrees. */
  function stamp(status:'LUNAS'|'DP',px:number,top:number,w=81,h=32){
    const c=color(MASTER_STAMP_COLORS[status]),theta=7*Math.PI/180;
    const origin={x:px,y:height-top-h};
    const at=(dx:number,dy:number)=>({x:origin.x+dx*Math.cos(theta)-dy*Math.sin(theta),y:origin.y+dx*Math.sin(theta)+dy*Math.cos(theta)});
    const rect=(dx:number,dy:number,rw:number,rh:number,fill?:RGB,stroke?:RGB,bw=0)=>page.drawRectangle({...at(dx,dy),width:rw,height:rh,rotate:degrees(7),...(fill?{color:fill}:{}),...(stroke?{borderColor:stroke}:{}),borderWidth:bw});
    rect(0,0,w,h,white,c,1.1);rect(2,2,w-4,h-4,undefined,c,.55);rect(2,2,w-4,h*.29,c);
    const word=status,sub=status==='DP'?'DOWN PAYMENT':'PAID IN FULL';
    const titleSize=fit(word,w-11,h*.56,serif,9),subSize=fit(sub,w-10,h*.19,bold,4.5);
    page.drawText(word,{...at((w-measure(word,titleSize,serif))/2,h*.36),size:titleSize,font:serif,color:c,rotate:degrees(7)});
    page.drawText(sub,{...at((w-measure(sub,subSize,bold))/2,4),size:subSize,font:bold,color:white,rotate:degrees(7)});
  }
  function icon(kind:'location'|'wa'|'mail',px:number,top:number){
    const py=height-top;
    if(kind==='location'){page.drawSvgPath('M 5 10 C 3 7 0 5 0 3 A 5 5 0 0 1 10 3 C 10 5 7 8 5 10 Z',{x:px,y:py,scale:.86,borderColor:cyan,borderWidth:.8});page.drawCircle({x:px+4.3,y:py-2.5,size:1.5,borderColor:cyan,borderWidth:.7});}
    else if(kind==='wa'){page.drawCircle({x:px+4.5,y:py-4.5,size:4.5,borderColor:cyan,borderWidth:.8});rule(px+1,top+7,px,top+10,cyan,.8);rule(px,top+10,px+3.5,top+8.5,cyan,.8);page.drawSvgPath('M 2 2 Q 2 6 6 7 L 7 5 L 5 4 L 4 5 Q 3 4 4 3 L 3 1 Z',{x:px+1,y:py,scale:.85,borderColor:cyan,borderWidth:.5});}
    else{page.drawRectangle({x:px,y:py-7,width:10,height:7,borderColor:cyan,borderWidth:.8});rule(px,top,px+5,top+4,cyan,.7);rule(px+5,top+4,px+10,top,cyan,.7);}
  }
  function footer(portrait:boolean){
    const top=height-(portrait?53:27);
    rule(x,top,right,top,blue,.6);
    const groups=portrait?[
      {label:'Alamat',values:['Jl. Baturaden Raya No. 25','Ciwastra - Kota Bandung'],kind:'location' as const,w:142},
      {label:'Reservasi & Informasi',values:['+62811669805'],kind:'wa' as const,w:111},
      {label:'Kritik & Saran',values:['hello@baturaden25.com'],kind:'mail' as const,w:115}
    ]:[
      {label:'Alamat',values:['Jl. Baturaden Raya No. 25, Ciwastra - Kota Bandung'],kind:'location' as const,w:usable*.40},
      {label:'Reservasi & Informasi',values:['+62811669805'],kind:'wa' as const,w:usable*.30},
      {label:'Kritik & Saran',values:['hello@baturaden25.com'],kind:'mail' as const,w:usable*.30}
    ];
    let px=(width-groups.reduce((a,g)=>a+g.w,0))/2;
    groups.forEach((g,i)=>{
      if(i)rule(px,top+4,px,top+(portrait?36:22));
      icon(g.kind,px+5,top+7);const tx=px+20;
      text(g.label,tx,top+4,fit(g.label,g.w-24,6.4,regular),regular,muted);
      g.values.forEach((v,j)=>text(v,tx,top+12+j*9,fit(v,g.w-24,7.0,bold,5.8),bold));px+=g.w;
    });
  }
  function terms(top:number){
    section('Catatan Penting & Ketentuan',x,top,usable);box(x,top+14,usable,35);
    const entries=[
      ['Pembayaran yang telah diterima ','tidak dapat dibatalkan maupun dikembalikan.'],
      ['Reschedule dapat diajukan ','maksimal 2 jam sebelum waktu check-in.'],
      ['Keterlambatan check-out dapat dikenakan ','biaya overtime atau extend.'],
    ];
    entries.forEach(([a,b],i)=>{const y=top+18+i*10;page.drawCircle({x:x+7,y:height-y-3,size:.8,color:blue});text(a!,x+13,y,7.1,italic);text(b!,x+13+measure(a!,7.1,italic),y,7.1,boldItalic);});
  }
  return {x,right,usable,text,rightText,box,rule,section,cell,timeCell,header,table,stamp,footer,terms,fit,wrap,measure};
}
export async function generateMasterPrimaryPdf(data:PaymentConfirmation,logoPng:Uint8Array,bytes?:ConfirmationFontBytes):Promise<Uint8Array|null>{
  const p=confirmationReceiptPresentation(data);
  if(p.kind==='SUMMARY'||data.totals.status==='UNPAID'||data.history.length>8)return null;
  const titles={CHECKIN:'BUKTI PEMBAYARAN CHECK-IN',BOOKING_FULL:'BUKTI BOOKING LUNAS',BOOKING_DP:'BUKTI PEMBAYARAN DP',BOOKING_SETTLEMENT:'BUKTI PELUNASAN BOOKING',BOOKING_PARTIAL:'BUKTI PEMBAYARAN BOOKING'} as const;
  const codes={CHECKIN:'CI',BOOKING_FULL:'BO-LUNAS',BOOKING_DP:'BO-DP',BOOKING_SETTLEMENT:'BO-PELUNASAN',BOOKING_PARTIAL:'BO-SEBAGIAN'} as const;
  const title=titles[p.kind];
  const {pdf,page,logo,width,height,fonts}=await makeDocument(logoPng,bytes,false,title,data.business.name);
  const d=drawing(page,width,height,fonts);const {x,right,usable}=d;
  try{
    d.header(logo,logo,data.transactionNumber,codes[p.kind],title,p.title);
    const top=69,gap=5,left=usable*.44,rightW=usable-left-gap,rx=x+left+gap;
    d.section('Informasi Tamu',x,top,left);d.section('Informasi Menginap',rx,top,rightW);
    let y=top+14;
    d.cell('Nama Tamu',data.guest.name,x,y,left*.53,22);d.cell('No. WhatsApp',data.guest.phone??'-',x+left*.53,y,left*.47,22);
    d.cell('Alamat Tamu',data.guest.address??'-',x,y+22,left,22);
    d.cell('Jumlah Tamu',data.guests.total+' Orang',x,y+44,left*.53,22);
    d.cell('Tamu Tambahan',data.guests.extra?data.guests.extra+' Orang':'-',x+left*.53,y+44,left*.47,22);
    // Reservation-specific request only; never use guests.notes.
    const request = clean(data.guestRequest ?? "").trim();
    const available = left - 12;
    let display = request;
    while (display && fonts.bold.widthOfTextAtSize(display + (display === request ? "" : "..."), 6.5) > available) display = display.slice(0,-1);
    d.cell("Permintaan Tamu", display ? display + (display === request ? "" : "...") : "-",x,y+66,left,22);
    d.cell('Tipe Kamar',data.room.type,rx,y,rightW*.5,22);d.cell('No. Kamar',data.room.number,rx+rightW*.5,y,rightW*.5,22);
    d.cell('Paket',data.package.name,rx,y+22,rightW*.5,22);d.cell('Season',data.season??'-',rx+rightW*.5,y+22,rightW*.5,22);
    const times=confirmationStayDisplayTimes(data.times);
    d.timeCell(data.transactionStatus==='booking'?'Jadwal Check-in':'Check-in',times.checkIn,rx,y+44,rightW*.5,44);
    d.timeCell(times.actualCheckOut?'Check-out Aktual (Check-out Actual)':'Batas Check-out (Check-out Due)',times.checkOut,rx+rightW*.5,y+44,rightW*.5,44);
    const rows=[
      {label:'Harga Kamar',value:money(data.totals.room)},
      {label:'Tamu Tambahan',value:optionalMoney(data.totals.extraGuest)},
      {label:'Total Tagihan',value:money(data.totals.bill),emphasis:true},
      {label:'DP Diterima',value:optionalMoney(p.kind==='BOOKING_FULL'?0:p.dp)},
      {label:p.kind==='CHECKIN'?'Pembayaran Check-in':p.kind==='BOOKING_FULL'?'Pembayaran Booking':'Pelunasan',value:optionalMoney(p.kind==='BOOKING_FULL'?data.totals.netPaid:p.other)},
      {label:'Total Dibayar',value:money(data.totals.netPaid),emphasis:true,blue:true},
      {label:'Sisa Tagihan',value:money(data.totals.remaining),emphasis:true}
    ];
    y=d.table(rows,y+93,12.6);
    const methods=masterPaymentMethods(data.history).map(([m,v],i,a)=>a.length===1?m:m+' '+money(v)).join(' / ');
    const staff=masterServedBy(data.history);
    d.text('Metode Pembayaran',x+2,y+4,6.5,fonts.regular,muted);
    d.text(methods,x+2,y+13,d.fit(methods,usable*.31,8.2,fonts.bold,6.5),fonts.bold);
    d.text('Served by',x+usable*.34,y+4,6.5,fonts.regular,muted);
    d.text(staff,x+usable*.34,y+13,d.fit(staff,usable*.43,8.2,fonts.bold,6.5),fonts.bold);
    d.text('Dibuat: '+masterWibTimestamp(data.generatedAt),x+2,y+25,6.2,fonts.regular,muted);
    pdf.setKeywords(data.history.map(h=>h.id));
    const refs=data.history.map(h=>h.id).join(' / ');
    const refDisplay=d.measure('Ref: '+refs,6.2,fonts.regular)<=usable*.77?refs:data.history.map(h=>h.id.slice(-8).toUpperCase()).join(' / ');
    d.text('Ref: '+refDisplay,x+2,y+33,d.fit('Ref: '+refDisplay,usable*.77,6.2,fonts.regular),fonts.regular,muted);
    // The 7-degree tilt raises the right corner by about 9.6 pt. Keep the entire stamp clear of the amounts table.
    d.stamp(data.totals.status==='PAID'?'LUNAS':'DP',right-84,y+12,79,29);
    d.terms(y+42);d.footer(false);
    // Preserve the existing complete summary for atypically long input.
    if(y+91>height-28)throw new MasterOverflow('Ruang dokumen A5 tidak mencukupi.');
    return await pdf.save();
  }catch(e){if(e instanceof MasterOverflow)return null;throw e;}
}
export type SupplementMasterSpec={
  code:'EG'|'ET'|'OT'|'PK'|'TM';title:string;section:string;
  details:[string,string][];times?:[string,string][];
  costs:[string,number][];history:History[];chargeTotal:number;
  room?:{type:string;number:string};
};
export async function generateMasterSupplementPdf(data:PaymentConfirmation,spec:SupplementMasterSpec,logoPng:Uint8Array,bytes?:ConfirmationFontBytes){
  if(spec.history.length<1||spec.history.some(p=>p.type!=='payment')||spec.history.reduce((n,p)=>n+p.amount,0)!==spec.chargeTotal||spec.costs.reduce((n,p)=>n+p[1],0)!==spec.chargeTotal)throw Error('Biaya tambahan tidak cocok dengan ledger resmi.');
  const {pdf,page,logo,width,height,fonts}=await makeDocument(logoPng,bytes,true,spec.title,data.business.name);
  const d=drawing(page,width,height,fonts);const {x,right,usable}=d;
  d.header(logo,logo,data.transactionNumber,spec.code,spec.title,'');
  let y=78;
  d.section('Informasi Tamu',x,y,usable,19);y+=19;
  const room=spec.room??data.room;
  d.cell('Nama Tamu',data.guest.name,x,y,usable*.47,32,10);
  d.cell('Tipe Kamar',room.type,x+usable*.47,y,usable*.32,32,10);
  d.cell('No. Kamar',room.number,x+usable*.79,y,usable*.21,32,10);y+=40;
  d.section(spec.section,x,y,usable,19);y+=19;
  for(let i=0;i<spec.details.length;i+=2){
    const a=spec.details[i]!,b=spec.details[i+1];
    d.cell(a[0],a[1],x,y,b?usable/2:usable,30,10);
    if(b)d.cell(b[0],b[1],x+usable/2,y,usable/2,30,10);
    y+=30;
  }
  if(spec.times?.length){for(let i=0;i<spec.times.length;i+=2){const a=spec.times[i]!,b=spec.times[i+1];d.timeCell(a[0],a[1],x,y,b?usable/2:usable,52);if(b)d.timeCell(b[0],b[1],x+usable/2,y,usable/2,52);y+=52;}}
  y+=9;
  const rows=[...spec.costs.map(([label,v])=>({label,value:money(v)})),...masterPaymentMethods(spec.history).map(([m,v])=>({label:'Pembayaran '+m,value:money(v)})),{label:'Total Dibayar',value:money(spec.chargeTotal),emphasis:true,blue:true}];
  y=d.table(rows,y,20);
  const staff=masterServedBy(spec.history);
  d.text('Served by',x+2,y+9,7,fonts.regular,muted);d.text(staff,x+2,y+19,d.fit(staff,usable-100,9.5,fonts.bold),fonts.bold);
  d.text('Dibuat: '+masterWibTimestamp(data.generatedAt),x+2,y+32,7,fonts.regular,muted);
  const refs=spec.history.map(p=>p.id.slice(-8).toUpperCase()).join(' / ');
  d.text('Ref: '+refs,x+2,y+42,7,fonts.regular,muted);
  pdf.setKeywords(spec.history.map(p=>p.id));
  // Refunds are not linked to a particular charge; do not assert a settled balance after an unallocated refund.
  if(data.totals.refunded===0)d.stamp('LUNAS',right-86,y+16,81,32);
  else d.text('Ada refund - cek riwayat',right-100,y+21,6.6,fonts.bold,muted);
  y+=57;
  d.section('Catatan Penting',x,y,usable,17);d.box(x,y+17,usable,30);
  d.text('Bukti ini hanya mencakup pembayaran biaya tambahan di atas,',x+6,y+21,8,fonts.italic);
  d.text('bukan pelunasan seluruh tagihan menginap.',x+6,y+32,8,fonts.italic);
  if(y+47>height-54)throw Error('Rincian pembayaran tambahan terlalu panjang untuk A5.');
  d.footer(true);return pdf.save();
}
