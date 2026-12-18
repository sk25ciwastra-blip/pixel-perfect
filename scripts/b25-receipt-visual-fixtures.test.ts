// Actual app PDF generators, synthetic fixture only. No DB, no printing, no network.
import { test, expect, mock } from 'bun:test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { buildPaymentConfirmation, type ConfirmationInput } from '../src/lib/payment-confirmation';
import { generatePaymentConfirmationPdf, CONFIRMATION_LOGO, CONFIRMATION_FONTS } from '../src/lib/payment-confirmation-pdf';
import { confirmationDownloadFilename } from '../src/lib/payment-confirmation-filename';
function fixture(): ConfirmationInput {
  return {
    transaction: { day_mode:'weekday', id: 'tx', transaction_number: 'BTRDTRX-000025', status: 'check_in', guest_id: 'guest', room_id: 'room',
      package_id: 'pkg', price_snapshot: 80000, base_price_snapshot: 80000, extra_guest_charge: 0,
      extra_guest_count: 0, extra_guest_unit_price: 50000, guest_count: 2,
      scheduled_check_in: '2026-11-12T06:58:00+07:00', scheduled_check_out: '2026-11-12T08:58:00+07:00',
      started_at: '2026-11-12T07:13:12+07:00', ends_at: '2026-11-12T08:58:00+07:00', checked_out_at: null,
      updated_at: '2026-11-12T07:13:12+07:00' },
    guest: { id: 'guest', full_name: 'Dewi Putri (SIMULASI)', phone: '081234567890' },
    room: { id: 'room', room_number: '03', room_type_id: 'type' }, roomType: { id: 'type', name: 'Superior A' },
    package: { id: 'pkg', name: 'Paket 2 Jam', time_mode: 'duration_midnight_cap' },
    payments: [
      { id: 'p2', transaction_id: 'tx', amount: 40000, created_at: '2026-11-12T07:12:00+07:00', kind: 'payment', method: 'QRIS', servedBy: 'Siti (Simulasi)' },
      { id: 'p1', transaction_id: 'tx', amount: 40000, created_at: '2026-11-12T06:00:00+07:00', kind: 'dp', method: 'QRIS', servedBy: 'Rina (Simulasi)' },
    ],
    refunds: [], refundsComplete: true, canReadGuestPhone: true,
    business: { name: 'Baturaden 25 Homestay', address: 'Jl. Baturaden Raya No. 25, Ciwastra', city: 'Kota Bandung', whatsapp: '0811669505' },
    generatedAt: '2026-11-12T07:14:00+07:00',
  };
}


const dir='artifacts/b25-receipt-preview';
const logoPng=new Uint8Array(readFileSync('public'+CONFIRMATION_LOGO));
const fontBytes=Object.fromEntries(Object.entries(CONFIRMATION_FONTS).map(([key,url])=>[key,new Uint8Array(readFileSync('public'+url))])) as import('../src/lib/payment-confirmation-pdf').ConfirmationFontBytes;
let selected:ReturnType<typeof buildPaymentConfirmation>;
let revalidated=0;
let captured:Blob|undefined;
let capturedName='';
mock.module('../src/integrations/supabase/client',()=>({supabase:{}}));
mock.module('../src/lib/payment-confirmation-data',()=>({
  loadPaymentConfirmation:async()=>selected,
  revalidatePaymentConfirmation:async(data:unknown)=>{expect(data).toBe(selected);revalidated++;}
}));
mock.module('../src/lib/payment-confirmation-assets',()=>({loadConfirmationPdfAssets:async()=>({logoPng,fontBytes})}));
const validIds=(ids:string[])=>ids.length===1?ids:[];
mock.module('../src/lib/extra-guest-receipt',()=>({extraGuestPaymentIds:validIds}));
mock.module('../src/lib/stay-time-receipt',()=>({stayTimePaymentIds:validIds}));
async function save(name:string,bytes:Uint8Array,width:number,height:number,allowContinuation=false){
 const pdf=await PDFDocument.load(bytes);
 if(allowContinuation)expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
 else expect(pdf.getPageCount()).toBe(1);
 for(const page of pdf.getPages()){
  expect(page.getWidth()).toBeCloseTo(width*72/25.4,2);
  expect(page.getHeight()).toBeCloseTo(height*72/25.4,2);
  expect(page.node.Resources()?.toString()).toContain('XObject');
 }
 writeFileSync(dir+'/'+name,bytes);
}
test('generate nine actual mixed landscape and portrait payment PDF previews (synthetic ledger)',async()=>{
 mkdirSync(dir,{recursive:true});
 for(const kind of ['CI','BO-LUNAS','BO-DP','BO-PELUNASAN','RINGKASAN']){
  const input=fixture();
  if(kind==='CI'){input.transaction.scheduled_check_in=null;input.transaction.scheduled_check_out=null;input.payments=[{...input.payments[0]!,amount:80000}];}
  if(kind==='BO-LUNAS')input.payments=[{...input.payments[0]!,amount:80000}];
  if(kind==='BO-DP')input.payments=[input.payments[1]!];
  if(kind==='BO-DP'||kind==='BO-LUNAS')Object.assign(input.transaction,{status:'booking',started_at:null,ends_at:null});
  const summary=kind==='RINGKASAN';
  if(summary){
   Object.assign(input.transaction,{guest_count:3,extra_guest_count:1,extra_guest_charge:50000,price_snapshot:130000,ends_at:'2026-11-12T10:58:00+07:00'});
   input.chargeEvents=[{id:'eg',transaction_id:'tx',kind:'extra_guest',amount:50000,created_at:'2026-11-12T07:30:00+07:00'},{id:'et',transaction_id:'tx',kind:'extend',amount:80000,created_at:'2026-11-12T08:50:00+07:00'},{id:'ot',transaction_id:'tx',kind:'overtime',amount:50000,created_at:'2026-11-12T11:20:00+07:00'}];
   for(const event of input.chargeEvents)input.payments.push({id:'p-'+event.id,transaction_id:'tx',kind:'payment',method:'Cash',servedBy:'Rina (Simulasi)',amount:event.amount,created_at:event.created_at,charge_event_id:event.id});
  }
  const data=buildPaymentConfirmation(input);
  const filename=confirmationDownloadFilename(data,'pdf',summary);
  expect(filename).toBe(kind+'-DEWI-7890-BTRDTRX-000025.pdf');
  await save(filename,await generatePaymentConfirmationPdf(data,logoPng,fontBytes,summary),210,148,summary);
 }
 const create=URL.createObjectURL;
 const revoke=URL.revokeObjectURL;
 const documentDescriptor=Object.getOwnPropertyDescriptor(globalThis,'document');
 URL.createObjectURL=(blob)=>{captured=blob as Blob;return 'blob:fixture';};
 URL.revokeObjectURL=()=>{};
 Object.defineProperty(globalThis,'document',{configurable:true,value:{body:{appendChild(){}},createElement(){return {href:'',download:'',click(){capturedName=this.download;},remove(){}};}}});
 try{
  const {downloadExtraGuestMiniPdf}=await import('../src/lib/extra-guest-mini-pdf');
  const {downloadStayTimeMiniPdf}=await import('../src/lib/stay-time-mini-pdf');
  for(const kind of ['extra_guest','overtime','extend'] as const){
   const input=fixture();
   const paymentId='00000000-0000-4000-8000-000000000001',eventId='event-1';
   const charge=kind==='extend'?80000:50000;
   const time='2026-11-12T09:15:00+07:00';
   if(kind==='extra_guest')Object.assign(input.transaction,{guest_count:3,extra_guest_count:1,extra_guest_charge:50000,price_snapshot:130000});
   input.chargeEvents=[{id:eventId,transaction_id:'tx',kind,amount:charge,created_at:time}];
   input.payments.push({id:paymentId,transaction_id:'tx',amount:charge,created_at:time,kind:'payment',method:'QRIS',servedBy:'Siti (Simulasi)',charge_event_id:eventId});
   selected=buildPaymentConfirmation(input);
   captured=undefined;capturedName='';
   const common={transactionId:'tx',transactionNumber:'BTRDTRX-000025',paymentIds:[paymentId],chargeTotal:charge};
   if(kind==='extra_guest')await downloadExtraGuestMiniPdf({...common,addedCount:1,currentGuestCount:3});
   else await downloadStayTimeMiniPdf({...common,kind,newDeadline:kind==='extend'?'2026-11-12T10:58:00+07:00':'2026-11-12T08:58:00+07:00',previousDeadline:'2026-11-12T08:58:00+07:00',billedHours:1,extendPackage:'Paket 2 Jam'});
   const code=kind==='extra_guest'?'EG':kind==='overtime'?'OT':'ET';
   expect(capturedName).toBe(code+'-DEWI-7890-BTRDTRX-000025.pdf');
   if(!captured)throw Error('Actual PDF download was not captured');
   await save(capturedName,new Uint8Array(await (captured as Blob).arrayBuffer()),148,210);
  }
  expect(revalidated).toBe(3);
  const {generateMasterSupplementPdf}=await import('../src/lib/payment-proof-master-a5');
  const sample=buildPaymentConfirmation(fixture());
  const transferHistory=[{...sample.history[0]!,id:'transfer-cash',method:'Cash',amount:10000},{...sample.history[0]!,id:'transfer-qris',method:'QRIS',amount:15000}];
  await save('PK-SIMULASI.pdf',await generateMasterSupplementPdf(sample,{code:'PK',title:'BUKTI PEMBAYARAN PINDAH KAMAR',section:'Informasi Pindah Kamar',details:[['Kamar asal','03 / Superior A'],['Kamar tujuan','06 / Deluxe'],['Status saat pindah','Booking'],['Season','Weekday']],times:[['Jadwal Check-in',sample.times.scheduledCheckIn],['Batas Check-out',sample.times.checkoutDeadline]],costs:[['Biaya administrasi',10000],['Selisih tarif kamar',15000]],history:transferHistory,chargeTotal:25000,room:{number:'06',type:'Deluxe'}},logoPng,fontBytes),148,210);
 }finally{
  URL.createObjectURL=create;URL.revokeObjectURL=revoke;
  if(documentDescriptor)Object.defineProperty(globalThis,'document',documentDescriptor);
  else Reflect.deleteProperty(globalThis,'document');
 }
});
