import {test,expect} from 'bun:test';
import {readFileSync} from 'node:fs';
import {PDFDocument} from 'pdf-lib';
import {generateMasterPrimaryPdf,generateMasterSupplementPdf,masterWibParts,MASTER_STAMP_COLORS,masterPaymentMethods} from '../src/lib/payment-proof-master-a5';
import type {PaymentConfirmation} from '../src/lib/payment-confirmation';
const logo=new Uint8Array(readFileSync('public/assets/email/b25-daily-weekly.png'));
const data={transactionId:'tx',transactionNumber:'SIM-TRX-001',transactionStatus:'check_in',origin:'WALK_IN',generatedAt:'17 Dec 2026, 12:04 WIB',business:{name:'Baturaden 25 Homestay',address:'-',city:'-',whatsapp:'-'},guest:{name:'TAMU CONTOH',phone:null,address:''},room:{number:'04',type:'Superior B'},package:{code:'P4',name:'Paket 4 Jam'},guests:{total:2,extra:0,unitPrice:50000},season:'Weekday',times:{scheduledCheckIn:'Not available',scheduledCheckOut:'Not available',actualCheckIn:'17 Dec 2026, 12:04 WIB',checkoutDeadline:'17 Dec 2026, 16:04 WIB',actualCheckOut:'Not available'},totals:{room:100000,extraGuest:0,bill:100000,grossPaid:100000,refunded:0,netPaid:100000,remaining:0,credit:0,status:'PAID'},history:[{id:'p1',type:'payment',kind:'Payment / Settlement',method:'Cash',date:'17 Dec 2026, 12:04 WIB',amount:100000,servedBy:'Operator Contoh'}],charges:{roomTransfer:0,extend:0,overtime:0,extraGuest:0}} as unknown as PaymentConfirmation;
test('approved status colors and WIB weekdays',()=>{expect(MASTER_STAMP_COLORS).toEqual({LUNAS:'#E32636',DP:'#B86B0B'});expect(masterWibParts('17 Dec 2026, 12:04 WIB')).toEqual({date:'Kamis, 17 Des 2026',time:'12.04 WIB'});});
test('four primary variants fit one A5 landscape, both embedded fonts and fallback',async()=>{
  const fontBytes=Object.fromEntries(Object.entries({regular:'roboto-latin-400-normal',bold:'roboto-latin-700-normal',medium:'roboto-latin-500-normal',italic:'roboto-latin-400-italic',serif:'merriweather-latin-900-normal',script:'great-vibes-latin-400-normal',termsItalic:'Lato-Italic',termsBoldItalic:'Lato-BoldItalic'}).map(([k,v])=>[k,new Uint8Array(readFileSync('public/fonts/pdf/'+v+'.ttf'))])) as import('../src/lib/payment-confirmation-pdf').ConfirmationFontBytes;
  for(const k of ['CI','DP','FULL','SETTLEMENT']){
    const doc=structuredClone(data);if(k!=='CI'){doc.origin='BOOKING';doc.transactionStatus='booking';}
    if(k==='DP'){doc.history[0]!.kind='Deposit (DP)';doc.history[0]!.amount=50000;Object.assign(doc.totals,{netPaid:50000,grossPaid:50000,remaining:50000,status:'PARTIALLY PAID'});}
    if(k==='FULL')doc.history[0]!.kind='Deposit (DP)';
    if(k==='SETTLEMENT'){doc.history[0]!.amount=50000;doc.history[0]!.kind='Deposit (DP)';doc.history.push({...doc.history[0]!,id:'p2',kind:'Payment / Settlement',method:'QRIS'});}
    for(const fonts of [undefined,fontBytes]){const bytes=await generateMasterPrimaryPdf(doc,logo,fonts);expect(bytes).not.toBeNull();const pdf=await PDFDocument.load(bytes!);expect(pdf.getPageCount()).toBe(1);expect(pdf.getPage(0).getWidth()).toBeCloseTo(210*72/25.4,2);expect(pdf.getPage(0).getHeight()).toBeCloseTo(148*72/25.4,2);}
  }
});
test('portrait charge proof keeps split tender totals, all four types; reject mismatched totals',async()=>{
  const history=[{...data.history[0]!,amount:30000},{...data.history[0]!,id:'p2',method:'QRIS',amount:50000}];
  expect(masterPaymentMethods(history)).toEqual([['CASH',30000],['QRIS',50000]]);
  for(const code of ['EG','ET','OT','PK'] as const){
    const spec={code,title:'BUKTI PEMBAYARAN '+code,section:'Informasi Tambahan',details:[['A','1'],['B','2'],['C','3'],['D','4']] as [string,string][],times:[['Check-in',data.times.actualCheckIn],['Batas Check-out',data.times.checkoutDeadline]] as [string,string][],costs:[['Biaya administrasi',30000],['Selisih tarif kamar',50000]] as [string,number][],history,chargeTotal:80000};
    const pdf=await PDFDocument.load(await generateMasterSupplementPdf(data,spec,logo));expect(pdf.getPageCount()).toBe(1);expect(pdf.getPage(0).getWidth()).toBeCloseTo(148*72/25.4,2);
    await expect(generateMasterSupplementPdf(data,{...spec,chargeTotal:79999},logo)).rejects.toThrow('ledger');
  }
});
