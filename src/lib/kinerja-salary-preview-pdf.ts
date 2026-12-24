import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { PREVIEW_STAFF, PREVIEW_PERIODS, previewSalary, type PreviewDay, type PreviewPeriod, type StaffId } from './kinerja-karyawan-preview';
import type { ConfirmationPdfAssets } from './payment-confirmation-assets';

// Synthetic presentation only; no receipt, payroll, payment or operational data.
export async function createSalaryPreviewPdf(period:PreviewPeriod,rows:PreviewDay[],id:StaffId,providedAssets?:ConfirmationPdfAssets|null){
  const assets=providedAssets===undefined?await import('./payment-confirmation-assets').then(m=>m.loadConfirmationPdfAssets()).catch(()=>null):providedAssets;
  const staff=PREVIEW_STAFF.find(s=>s.id===id)!;
  const month=PREVIEW_PERIODS.find(p=>p.id===period)!;
  const slip=previewSalary(period,rows,id);
  const pdf=await PDFDocument.create();
  pdf.setTitle('Slip Pendapatan Karyawan - SIMULASI - '+month.label);
  pdf.setAuthor('Baturaden 25 Homestay');
  const W=210*72/25.4,H=148*72/25.4, page=pdf.addPage([W,H]);
  if(assets?.fontBytes)pdf.registerFontkit(fontkit);
  const regular=assets?.fontBytes?await pdf.embedFont(assets.fontBytes.regular,{subset:true}):await pdf.embedFont(StandardFonts.Helvetica);
  const bold=assets?.fontBytes?await pdf.embedFont(assets.fontBytes.bold,{subset:true}):await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink=rgb(.13,.15,.17),muted=rgb(.34,.38,.43),blue=rgb(.027,.365,.663),pale=rgb(.918,.945,.961),line=rgb(.816,.851,.886),white=rgb(1,1,1),red=rgb(.76,.18,.22);
  const left=20,right=W-20,full=right-left;
  const money=(n:number)=>'Rp '+n.toLocaleString('id-ID');
  const date=(v:string)=>new Date(v+'T00:00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',day:'2-digit',month:'long',year:'numeric'});
  function text(v:string,x:number,top:number,size=9,font=regular,color=ink){page.drawText(v,{x,y:H-top-size*.85,size,font,color});}
  function rt(v:string,x:number,top:number,size=9,font=bold,color=ink){text(v,x-font.widthOfTextAtSize(v,size),top,size,font,color);}
  function box(x:number,t:number,w:number,h:number,fill=white){page.drawRectangle({x,y:H-t-h,width:w,height:h,color:fill,borderColor:line,borderWidth:.5});}
  function section(title:string,x:number,t:number,w:number){box(x,t,w,18,pale);text(title,x+8,t+5,9,bold,blue);}
  function field(label:string,value:string,x:number,t:number,w:number){box(x,t,w,35);text(label,x+8,t+5,8,regular,muted);text(value,x+8,t+17,10,bold);}
  function row(label:string,value:string,t:number,emphasis=false){box(left,t,full,23,emphasis?pale:white);text(label,left+8,t+7,10,emphasis?bold:regular);rt(value,right-8,t+7,10,bold,emphasis?blue:ink);}
  if(assets?.logoPng){
    const logo=await pdf.embedPng(assets.logoPng),h=Math.min(34,235*logo.height/logo.width);
    page.drawImage(logo,{x:left,y:H-10-h,height:h,width:h*logo.width/logo.height});
  }else{ text('BATURADEN 25 HOMESTAY',left,16,16,bold,blue);text('Manajemen',left,35,9,regular,muted); }
  box(right-184,10,184,34);text('PERIODE PENDAPATAN',right-176,15,7,regular,muted);text(month.label,right-176,26,11,bold);rt('SIMULASI',right-8,26,8,bold,red);
  page.drawLine({start:{x:left,y:H-49},end:{x:right,y:H-49},color:line,thickness:.6});
  text('SLIP PENDAPATAN KARYAWAN',left,57,14,bold);
  rt((slip.issued?'Terbit contoh: ':'Rencana terbit: ')+date(slip.issuance)+' | 00.00 WIB',right,60,8,regular,muted);
  const half=full/2;
  section('Identitas Karyawan',left,79,full);
  field('Nama karyawan',staff.name,left,97,half);
  field('ID karyawan',staff.employeeCode,left+half,97,half);
  field('Jabatan',staff.role,left,132,half);
  field('Hari aktif (contoh, bukan absensi)',String(slip.activeDays),left+half,132,half);
  section('Rincian Pendapatan',left,178,full);
  row('Komisi FINAL',money(slip.commission),196);
  row('Bonus / insentif (contoh)',money(slip.bonus),219);
  row('Penyesuaian (contoh)',money(slip.adjustment),242);
  row('Total penghasilan bersih',money(slip.net),265,true);
  section('Status Pembayaran Contoh',left,299,full);
  field('Sudah dibayarkan',money(slip.paid),left,317,half);
  field('Sisa belum dibayar',money(slip.remaining),left+half,317,half);
  text('Dokumen simulasi. Bukan slip gaji resmi atau bukti pembayaran.',left,367,8,regular,muted);
  text('Tidak ada penerbitan maupun pembayaran otomatis yang dilakukan.',left,380,8,regular,muted);
  const stamp=slip.issued?'TERBIT CONTOH':'DRAF SIMULASI';
  const sx=right-132,sy=H-393;
  page.drawRectangle({x:sx,y:sy,width:130,height:33,borderColor:red,borderWidth:1.4,rotate:degrees(3)});
  page.drawText(stamp,{x:sx+8,y:sy+12,size:12,font:bold,color:red,rotate:degrees(3)});
  return pdf.save();
}
