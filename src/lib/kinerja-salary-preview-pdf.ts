import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import type { PDFFont, RGB } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { PREVIEW_STAFF, PREVIEW_PERIODS, previewSalary, type PreviewDay, type PreviewPeriod, type StaffId } from './kinerja-karyawan-preview';
import type { ConfirmationPdfAssets } from './payment-confirmation-assets';
import { MASTER_A5_LANDSCAPE } from './payment-proof-master-a5';

// Synthetic presentation only; no receipt, payroll, payment or operational data.
// Follow the approved digital proof's A5 landscape grid, blue/white palette,
// brand assets and double-border stamp, without using any receipt/ledger data.
export async function createSalaryPreviewPdf(period:PreviewPeriod,rows:PreviewDay[],id:StaffId,providedAssets?:ConfirmationPdfAssets|null){
  const assets=providedAssets===undefined?await import('./payment-confirmation-assets').then(m=>m.loadConfirmationPdfAssets()).catch(()=>null):providedAssets;
  const staff=PREVIEW_STAFF.find(s=>s.id===id)!;
  const month=PREVIEW_PERIODS.find(p=>p.id===period)!;
  const slip=previewSalary(period,rows,id);
  const pdf=await PDFDocument.create();
  pdf.setTitle('Slip Pendapatan Karyawan - SIMULASI - '+month.label);
  pdf.setAuthor('Baturaden 25 Homestay');
  pdf.setSubject('Pratinjau desain; bukan slip resmi atau bukti pembayaran.');
  const [W,H]=MASTER_A5_LANDSCAPE,page=pdf.addPage([W,H]);
  if(assets?.fontBytes)pdf.registerFontkit(fontkit);
  const fb=assets?.fontBytes;
  const [regular,bold,serif,italic]=await Promise.all([
    fb?pdf.embedFont(fb.regular,{subset:true}):pdf.embedFont(StandardFonts.Helvetica),
    fb?pdf.embedFont(fb.bold,{subset:true}):pdf.embedFont(StandardFonts.HelveticaBold),
    fb?pdf.embedFont(fb.serif,{subset:true}):pdf.embedFont(StandardFonts.TimesRomanBold),
    fb?pdf.embedFont(fb.italic,{subset:true}):pdf.embedFont(StandardFonts.HelveticaOblique),
  ]);
  const color=(hex:string)=>rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255);
  const ink=color('#20252B'),muted=color('#56616E'),blue=color('#075DA9'),pale=color('#EAF0F5'),line=color('#D0D9E2'),white=rgb(1,1,1),red=color('#BE3438');
  const left=20,right=W-20,full=right-left,gap=10;
  const money=(n:number)=>'Rp '+n.toLocaleString('id-ID');
  const date=(v:string)=>new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',weekday:'long',day:'2-digit',month:'short',year:'numeric'}).format(new Date(v+'T00:00:00+07:00'));
  const fit=(v:string,w:number,size:number,font:PDFFont=regular,min=7)=>{
    while(size>min&&font.widthOfTextAtSize(v,size)>w)size-=.2;
    if(font.widthOfTextAtSize(v,size)>w)throw Error('Teks slip terlalu panjang untuk A5.');
    return size;
  };
  function text(v:string,x:number,top:number,size=9,font=regular,c=ink){page.drawText(v,{x,y:H-top-size*.85,size,font,color:c});}
  function rt(v:string,x:number,top:number,size=9,font=bold,c=ink){text(v,x-font.widthOfTextAtSize(v,size),top,size,font,c);}
  function box(x:number,t:number,w:number,h:number,fill=white,stroke=line){page.drawRectangle({x,y:H-t-h,width:w,height:h,color:fill,borderColor:stroke,borderWidth:.5});}
  function rule(x1:number,t1:number,x2:number,t2:number,c=line,thickness=.5){page.drawLine({start:{x:x1,y:H-t1},end:{x:x2,y:H-t2},color:c,thickness});}
  function section(title:string,x:number,t:number,w:number){box(x,t,w,17,pale);text(title,x+8,t+4,9,bold,blue);}
  function field(label:string,value:string,x:number,t:number,w:number,h=31){
    box(x,t,w,h);
    text(label,x+8,t+5,fit(label,w-16,7.4,regular,6.5),regular,muted);
    text(value,x+8,t+16,fit(value,w-16,10,bold),bold);
  }
  function amount(label:string,value:string,x:number,t:number,w:number,h:number,highlight=false){
    box(x,t,w,h,highlight?pale:white);
    text(label,x+10,t+9,9,bold,highlight?blue:muted);
    text(value,x+10,t+26,fit(value,w-20,21,bold,12),bold,highlight?blue:ink);
  }
  // Official logo and period badge, in the same position as the transaction ID on digital proofs.
  if(assets?.logoPng){
    const logo=await pdf.embedPng(assets.logoPng),h=Math.min(34,235*logo.height/logo.width);
    page.drawImage(logo,{x:left,y:H-10-h,height:h,width:h*logo.width/logo.height});
  }else{
    text('BATURADEN 25 HOMESTAY',left,15,16,bold,blue);
    text('Manajemen',left,34,9,regular,muted);
  }
  const headerW=194,hx=right-headerW;
  box(hx,10,headerW,33);
  text('PERIODE PENDAPATAN',hx+8,15,7,regular,muted);
  text(month.label,hx+8,27,fit(month.label,headerW-74,11,bold),bold);
  box(right-62,23,54,14,pale);
  rt('SIMULASI',right-12,26,8,bold,red);
  rule(left,49,right,49);
  text('SLIP PENDAPATAN KARYAWAN',left,55,14,bold);
  rt('Rekap komisi bulanan',right,59,8,regular,muted);

  const identityW=(full-gap)*.5,infoX=left+identityW+gap,infoW=full-identityW-gap;
  section('Identitas Karyawan',left,78,identityW);
  section('Informasi Periode',infoX,78,infoW);
  field('Nama Lengkap',staff.name,left,95,identityW*.58);
  field('ID Karyawan',staff.employeeCode,left+identityW*.58,95,identityW*.42);
  field('Jabatan',staff.role,left,126,identityW*.58);
  field('Hari aktif (contoh)',String(slip.activeDays)+' hari',left+identityW*.58,126,identityW*.42);
  field(slip.issued?'Terbit (contoh)':'Jadwal penerbitan',date(slip.issuance)+' / 00.00 WIB',infoX,95,infoW*.69);
  field('Status dokumen',slip.issued?'TERBIT CONTOH':rows.length?'DRAF':'BELUM ADA DATA',infoX+infoW*.69,95,infoW*.31);
  field('Closing FINAL (contoh)',String(rows.filter(r=>r.status==='FINAL').length)+' hari',infoX,126,infoW*.5);
  field('Data rekap hingga',rows.length?date(rows.at(-1)!.date):'Tidak tersedia',infoX+infoW*.5,126,infoW*.5);

  const detailW=(full-gap)*.60,payX=left+detailW+gap,payW=full-detailW-gap;
  section('Rincian Pendapatan',left,168,detailW);
  section('Status Pembayaran (Contoh)',payX,168,payW);
  const valueX=left+detailW*.65;
  box(left,185,detailW,16,pale);
  text('Keterangan',left+8,190,8,bold);
  rt('Jumlah',left+detailW-8,190,8,bold);
  rule(valueX,185,valueX,201);
  const items:[string,number][]=[
    ['Komisi FINAL',slip.commission],
    ['Bonus / insentif (contoh)',slip.bonus],
    ['Penyesuaian (contoh)',slip.adjustment],
  ];
  items.forEach(([label,n],i)=>{
    const t=201+i*24;
    box(left,t,detailW,24);
    rule(valueX,t,valueX,t+24);
    text(label,left+8,t+8,9,regular);
    const v=money(n);
    rt(v,left+detailW-8,t+7,fit(v,left+detailW-valueX-16,10,bold),bold);
  });
  box(left,273,detailW,40,pale);
  text('Total Pendapatan Bersih',left+9,280,9,bold,blue);
  const total=money(slip.net);
  rt(total,left+detailW-9,292,fit(total,detailW-18,20,bold,12),bold,blue);
  amount('Sudah Dibayarkan',money(slip.paid),payX,185,payW,64);
  amount('Sisa Belum Dibayar',money(slip.remaining),payX,249,payW,64,true);

  const noteW=full-145;
  section('Catatan Penting',left,324,noteW);
  box(left,341,noteW,32);
  text('Dokumen simulasi; bukan slip gaji resmi atau bukti pembayaran.',left+8,348,8,italic,muted);
  text('Hari aktif bukan absensi. Tidak ada penerbitan atau pembayaran otomatis.',left+8,360,7.6,regular,muted);
  // Rotated, double-border stamp inspired by the digital proof. NEVER use a paid-in-full stamp.
  const sx=right-126,sy=H-372,sw=121,sh=36,angle=4,rad=angle*Math.PI/180;
  const at=(dx:number,dy:number)=>({x:sx+dx*Math.cos(rad)-dy*Math.sin(rad),y:sy+dx*Math.sin(rad)+dy*Math.cos(rad)});
  const stampRect=(dx:number,dy:number,w:number,h:number,fill?:RGB,stroke?:RGB,bw=0)=>page.drawRectangle({...at(dx,dy),width:w,height:h,rotate:degrees(angle),...(fill?{color:fill}:{}),...(stroke?{borderColor:stroke}:{}),borderWidth:bw});
  stampRect(0,0,sw,sh,white,red,1.1);
  stampRect(2,2,sw-4,sh-4,undefined,red,.5);
  stampRect(2,2,sw-4,10,red);
  const stampTitle=slip.issued?'TERBIT':rows.length?'DRAF':'BELUM ADA DATA',stampSub='DOKUMEN SIMULASI';
  const ss=fit(stampTitle,sw-12,16,serif,8);
  page.drawText(stampTitle,{...at((sw-serif.widthOfTextAtSize(stampTitle,ss))/2,17),size:ss,font:serif,color:red,rotate:degrees(angle)});
  page.drawText(stampSub,{...at((sw-bold.widthOfTextAtSize(stampSub,7))/2,4.7),size:7,font:bold,color:white,rotate:degrees(angle)});

  rule(left,386,right,386,blue,.6);
  text('Alamat',left,392,7,regular,muted);
  text('Jl. Baturaden Raya No. 25, Ciwastra - Kota Bandung',left,404,8,bold);
  text('Kontak Manajemen',left+full*.64,392,7,regular,muted);
  text('hello@baturaden25.com',left+full*.64,404,8,bold);
  return pdf.save();
}
