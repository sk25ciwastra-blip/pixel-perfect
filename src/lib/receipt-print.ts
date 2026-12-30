import { rpc } from "@/lib/data-live";
import { recordedOvertimeBreakdown } from "./year-end-pricing";
import { featureFlags } from "@/lib/feature-flags";
import { supabase } from "@/integrations/supabase/client";
import thermalLogo from "../assets/receipt-thermal-logo-monochrome.png?inline";
// Owner-approved thermal presentation override (2026-11-13). Remove once official
// contact configuration is aligned; never rewrite Cloud templates or old snapshots.
const THERMAL_CONTACT = Object.freeze({
  address: "Jl. Baturaden Raya No. 25, Ciwastra", city: "Kota Bandung", whatsapp: "0811669805", email: "hello@baturaden25.com",
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type JsonRecord = any;
export type ReceiptPrintData = {
  print_request_id: string;
  print_no: number;
  copy_label: string;
  status: string;
  receipt_snapshot: JsonRecord;
  template_snapshot: JsonRecord;
};
export type CompactExtraGuestPrint = {
  addedCount: number;
  currentGuestCount: number;
  chargeTotal: number;
  paymentCount: number;
};
export type CompactStayTimePrint = {
  kind: 'overtime' | 'extend';
  chargeTotal: number;
  paymentCount: number;
  newDeadline: string;
  previousDeadline?: string | undefined;
  billedHours?: number | undefined;
  extendPackage?: string | undefined;
};
function esc(value: unknown) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ??
      character,
  );
}
function money(value: unknown) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value ?? 0));
}
function row(label: string, value: unknown) {
  return (
    '<div class="row"><span>' + esc(label) + "</span><strong>" + esc(value) + "</strong></div>"
  );
}
function paymentRow(payment: JsonRecord, showMethod = true) {
  const chargeLabels: Record<string, string> = {
    extra_guest: "Extra Guest",
    room_transfer: "Pindah Kamar",
    extend: "Extend",
    overtime: "Overtime",
  };
  const kind = payment.charge_kind && chargeLabels[payment.charge_kind]
    ? chargeLabels[payment.charge_kind] :
  
    payment.kind === "dp" || payment.kind === "DEPOSIT" ? "Deposit" :
      payment.kind === "FINAL_PAYMENT" ? "Final Payment" :
      payment.kind === "PARTIAL_PAYMENT" ? "Partial Payment" :
      payment.kind === "payment" ? "Payment" : payment.kind;
  return (
    '<div class="payment"><span>' +
    esc(kind) +
    (showMethod && payment.method ? " · " + esc(payment.method) : "") +
    "</span><strong>" +
    money(payment.amount) +
    "</strong><small>" +
    esc(payment.created_at) +
    "</small></div>"
  );
}
/** Present only the NEW extra-guest fee; official receipt snapshots remain immutable.
 * The ordinary Booking/Check-in thermal template continues unchanged. */
export function compactExtraGuestReceiptHtml(data: ReceiptPrintData, info: CompactExtraGuestPrint) {
  // Reuse all original official snapshot/template integrity checks.
  receiptHtml(data);
  const snap = data.receipt_snapshot ?? {};
  const current = snap.current_payment ?? {};
  const template = data.template_snapshot ?? {};
  if (current.charge_kind !== 'extra_guest' ||
      !Number.isSafeInteger(Number(current.amount)) || Number(current.amount) <= 0 ||
      !Number.isSafeInteger(info.addedCount) || info.addedCount <= 0 ||
      !Number.isSafeInteger(info.currentGuestCount) || info.currentGuestCount < info.addedCount ||
      !Number.isSafeInteger(info.chargeTotal) || info.chargeTotal <= 0 ||
      !Number.isSafeInteger(info.paymentCount) || info.paymentCount < 1 || info.paymentCount > 2 ||
      !snap.registration_number || !snap.payment_reference || !current.method) {
    throw new Error('Snapshot struk Tambah Tamu belum valid atau tidak sesuai pembayaran tambahan.');
  }
  const copyNo = Number(data.print_no);
  const copyLabel = Number.isInteger(copyNo) && copyNo > 1
    ? 'SALINAN ' + (copyNo - 1) + '/COPY ' + (copyNo - 1) : '';
  const room = snap.room ?? {};
  const name = template.header?.title || snap.header?.name || 'Baturaden 25 Homestay';
  const rowShort = (label: string, value: unknown) =>
    '<div class="row"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>';
  return '<article class="receipt compact-extra-guest">' +
    (snap.is_test_print === true ? '<div class="test-receipt-banner">TEST PRINT · DEMO<br>NOT A VALID RECEIPT</div>' : '') +
    '<header><img class="thermal-logo" src="' + esc(thermalLogo) + '" alt="Baturaden 25 Homestay" width="1239" height="496">' +
    '<strong>' + esc(name) + '</strong><span class="thermal-contact">' + esc(THERMAL_CONTACT.address) +
    '</span><span>' + esc(THERMAL_CONTACT.city) + '</span><span>WhatsApp: ' + esc(THERMAL_CONTACT.whatsapp) + '</span><span>Kritik &amp; Saran:</span><span>' + esc(THERMAL_CONTACT.email) + '</span>' +
    (copyLabel ? '<b class="copy">' + esc(copyLabel) + '</b>' : '') + '</header>' +
    '<hr><h1>BUKTI TAMU TAMBAHAN</h1>' +
    rowShort('ID Transaksi', snap.registration_number) +
    rowShort('Ref. Pembayaran', snap.payment_reference) +
    rowShort('Waktu pembayaran', current.created_at) +
    rowShort('Kamar', String(room.number ?? '—') + ' / ' + String(room.type ?? '—')) +
    '<hr>' +
    rowShort('Tamu sebelumnya', String(info.currentGuestCount - info.addedCount) + ' orang') +
    rowShort('Tamu ditambahkan', '+' + String(info.addedCount) + ' orang') +
    rowShort('Jumlah tamu sekarang', String(info.currentGuestCount) + ' orang') +
    rowShort('Total biaya tambahan', money(info.chargeTotal)) +
    (info.paymentCount > 1 ? '<p class="compact-note">Pembayaran dibagi menjadi ' + info.paymentCount + ' struk.</p>' : '') +
    '<div class="compact-paid">' + rowShort('DIBAYAR · ' + String(current.method), money(current.amount)) + '</div>' +
    '<footer><strong>PEMBAYARAN DITERIMA</strong>' +
    '<p class="compact-note">Bukti biaya tamu tambahan, bukan rincian seluruh tagihan kamar.</p>' +
    '<small>Print #' + esc(data.print_no) + '</small></footer></article>';
}
/** Compact thermal 58mm receipt for exactly the newly recorded paid
 * Overtime/Extend action; reuses immutable official receipt snapshots,
 * the official POS58L printer dialog, and SALINAN copy numbering. */
export function compactStayTimeReceiptHtml(data: ReceiptPrintData, info: CompactStayTimePrint) {
  // Validate the template and snapshot by the same official renderer first.
  receiptHtml(data);
  const snap = data.receipt_snapshot ?? {};
  const current = snap.current_payment ?? {};
  const template = data.template_snapshot ?? {};
  if ((info.kind !== 'overtime' && info.kind !== 'extend') ||
      current.charge_kind !== info.kind ||
      !Number.isSafeInteger(Number(current.amount)) || Number(current.amount) <= 0 ||
      !Number.isSafeInteger(info.chargeTotal) || info.chargeTotal <= 0 ||
      !Number.isSafeInteger(info.paymentCount) || info.paymentCount < 1 || info.paymentCount > 2 ||
      !snap.registration_number || !snap.payment_reference || !current.method ||
      !info.newDeadline || !Number.isFinite(Date.parse(info.newDeadline))) {
    throw new Error('Snapshot struk Overtime/Extend tidak cocok dengan pembayaran resmi.');
  }
  const copyNo = Number(data.print_no);
  const copyLabel = Number.isInteger(copyNo) && copyNo > 1
    ? 'SALINAN ' + (copyNo - 1) + '/COPY ' + (copyNo - 1) : '';
  const room = snap.room ?? {};
  const title = template.header?.title || snap.header?.name || 'Baturaden 25 Homestay';
  const shortRow = (label: string, value: unknown) =>
    '<div class="row"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>';
  const heading = info.kind === 'overtime' ? 'BUKTI OVERTIME' : 'BUKTI EXTEND';
  const deadlineLabel = info.kind === 'extend' ? 'Batas baru' : 'Batas Check-out';
  const deadline = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short',
    year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(info.newDeadline)) + ' WIB';
  return '<article class="receipt compact-stay-time">' +
    (snap.is_test_print === true ? '<div class="test-receipt-banner">TEST PRINT · DEMO<br>NOT A VALID RECEIPT</div>' : '') +
    '<header><img class="thermal-logo" src="' + esc(thermalLogo) + '" alt="Baturaden 25 Homestay" width="1239" height="496">' +
    '<strong>' + esc(title) + '</strong><span class="thermal-contact">' + esc(THERMAL_CONTACT.address) +
    '</span><span>' + esc(THERMAL_CONTACT.city) + '</span><span>WhatsApp: ' + esc(THERMAL_CONTACT.whatsapp) + '</span><span>Kritik &amp; Saran:</span><span>' + esc(THERMAL_CONTACT.email) + '</span>' +
    (copyLabel ? '<b class="copy">' + esc(copyLabel) + '</b>' : '') + '</header>' +
    '<hr><h1>' + heading + '</h1>' +
    shortRow('ID Transaksi', snap.registration_number) +
    shortRow('Ref. Pembayaran', snap.payment_reference) +
    shortRow('Waktu pembayaran', current.created_at) +
    shortRow('Kamar', String(room.number ?? '—') + ' / ' + String(room.type ?? '—')) +
    shortRow(deadlineLabel, deadline) +
    (info.paymentCount > 1 ? '<p class="compact-note">Pembayaran terbagi menjadi ' + info.paymentCount + ' struk.</p>' : '') +
    '<div class="compact-paid">' +
    shortRow('DIBAYAR · ' + String(current.method), money(current.amount)) +
    '</div><footer><strong>PEMBAYARAN DITERIMA</strong>' +
    '<p class="compact-note">Hanya biaya ' + (info.kind === 'extend' ? 'Extend' : 'Overtime') +
    ', bukan pembayaran ulang kamar.</p>' +
    '<small>Print #' + esc(data.print_no) + '</small></footer></article>';
}

export function receiptHtml(data: ReceiptPrintData) {
  const s = data.receipt_snapshot ?? {};
  const t = data.template_snapshot ?? {};
  if (t.language !== "en" || Number(t.paper_width_mm) !== 58) {
    throw new Error("Receipt template must be English and 58 mm.");
  }

  const supportedBlocks = [
    "header", "transaction_details", "description", "payment_history",
    "current_payment", "totals", "footer",
  ];
  const requiredBlocks = supportedBlocks.filter((key) => key !== "payment_history");
  const blocks: string[] = Array.isArray(t.blocks)
    ? t.blocks.map((block: JsonRecord) => block?.key)
    : [];
  if (
    blocks.some((key) => !supportedBlocks.includes(key)) ||
    new Set(blocks).size !== blocks.length ||
    requiredBlocks.some((key) => !blocks.includes(key))
  ) {
    throw new Error("Receipt template blocks are incomplete or invalid.");
  }

  const h = s.header ?? {};
  const templateHeader = t.header ?? {};
  const templateFooter = t.footer ?? {};
  const room = s.room ?? {};
  const current = s.current_payment ?? {};
  const history = Array.isArray(s.payment_history) ? s.payment_history : [];
  const extraCharge = Number(s.extra_guest_charge || 0);
  const transferCharge = Number(s.room_transfer_charge || 0);
  const extendCharge = Number(s.extend_charge || 0);
  const overtimeCharge = Number(s.overtime_charge || 0);
  const baseRoomCharge = Number(s.total_bill || 0) - extraCharge - transferCharge - extendCharge - overtimeCharge;
  if (![extraCharge, transferCharge, extendCharge, overtimeCharge, baseRoomCharge]
    .every(value => Number.isSafeInteger(value) && value >= 0)) {
    throw new Error("Snapshot rincian tagihan struk tidak konsisten.");
  }
  const hasHistory = history.length > 0;
  const copyNo = Number(data.print_no);
  const copyLabel = Number.isInteger(copyNo) && copyNo > 1
    ? "SALINAN " + (copyNo - 1) + "/COPY " + (copyNo - 1)
    : "";
  const thankYou = templateFooter.thank_you ||
    (s.transaction_type === "BOOKING" ? "Thank you for booking" : "Thank you for your visit");
  // Presentation only: retain the authoritative snapshot status below the emphasis.
  const statusTitle = s.payment_status === "BALANCE DUE" ? "NOT PAID IN FULL" : s.payment_status;
  const chargeTitle: Record<string,string> = {extra_guest:'EXTRA GUEST PAYMENT',room_transfer:'ROOM TRANSFER PAYMENT',extend:'EXTEND PAYMENT',overtime:'OVERTIME PAYMENT'};
  const isDeposit = current.kind === 'DEPOSIT' || current.kind === 'dp';
  const isPaidInFull = ['PAID','PAID IN FULL'].includes(s.payment_status);
  const priorDeposit = history.some((payment:JsonRecord)=>payment.kind==='DEPOSIT'||payment.kind==='dp');
  const receiptTitle = chargeTitle[current.charge_kind] ?? (s.transaction_type==='WALK_IN'
    ? 'CHECK-IN PAYMENT RECEIPT'
    : isPaidInFull && !hasHistory ? 'BOOKING FULL PAYMENT'
    : isPaidInFull && priorDeposit && !isDeposit ? 'BOOKING SETTLEMENT'
    : isDeposit ? 'BOOKING DEPOSIT (DP)' : 'BOOKING PAYMENT');

  const content: Record<string, string> = {
    header:
      '<header><img class="thermal-logo" src="' + esc(thermalLogo) +
      '" alt="Baturaden 25 Homestay — DAILY &amp; WEEKLY" width="1239" height="496" loading="eager" decoding="sync"><strong>' +
      esc(templateHeader.title || h.name || "Baturaden 25 Homestay") +
      '</strong><span class="thermal-contact">' +
      esc(THERMAL_CONTACT.address) +
      "</span><span>" +
      esc(THERMAL_CONTACT.city) +
      "</span><span>WhatsApp: " +
      esc(THERMAL_CONTACT.whatsapp) +
      "</span><span>Kritik &amp; Saran:</span><span>" + esc(THERMAL_CONTACT.email) + "</span>" +
      (copyLabel ? '<b class="copy">' + esc(copyLabel) + "</b>" : "") +
      "</header>",
    transaction_details:
      "<hr><h1>" + esc(receiptTitle) + "</h1>" +
      row("Registration Number", s.registration_number) +
      row("Receipt Reference", s.payment_reference) +
      row("Served by", s.served_by?.name || s.served_by?.user_id) +
      row("Payment Method", current.method) +
      row("Transaction Type", s.transaction_type) +
      (s.transaction_type === "BOOKING"
        ? row("Scheduled Check-in", s.scheduled_check_in) +
          row("Scheduled Check-out", s.scheduled_check_out)
        : row("Actual Check-in", s.actual_check_in) +
          row("Estimated Check-out", s.estimated_check_out || s.actual_check_out || "—")),
    description:
      '<table class="description"><colgroup><col class="item-col"><col class="package-col"><col class="amount-col"></colgroup>' +
      '<thead><tr><th scope="col">DESCRIPTION</th><th scope="col">PACKAGE</th><th scope="col">AMOUNT</th></tr></thead><tbody>' +
      '<tr><td>Room ' + esc(String(room.number || "—")) + '<small>' + esc(room.type || "—") + '</small></td><td>' +
      esc(s.package) + '</td><td class="amount">' + money(baseRoomCharge) + '</td></tr>' +
      (extraCharge > 0
        ? '<tr><td>Extra Guest</td><td>' + esc(String(s.extra_guest_count) + " × " + money(50000)) +
          '</td><td class="amount">' + money(extraCharge) + '</td></tr>'
        : "") +
      (transferCharge > 0
        ? '<tr><td>Pindah Kamar</td><td>Biaya pindah &amp; selisih tipe</td><td class="amount">' + money(transferCharge) + '</td></tr>'
        : "") +
      (extendCharge > 0
        ? '<tr><td>Extend</td><td>Perpanjangan</td><td class="amount">' + money(extendCharge) + '</td></tr>'
        : "") +
      (overtimeCharge > 0
        ? '<tr><td>Overtime</td><td>Biaya overtime</td><td class="amount">' + money(overtimeCharge) + '</td></tr>'
        : "") + '</tbody></table>',
    payment_history: hasHistory
      ? '<section class="payment-section"><h2>PAYMENT HISTORY</h2>' +
        history.map((payment: JsonRecord) => paymentRow(payment, false)).join("") + '</section>'
      : "",
    current_payment:
      '<section class="payment-section current-payment"><h2>' + (hasHistory ? "CURRENT PAYMENT" : "PAYMENT") + "</h2>" +
      (hasHistory ? "" : row("Payment Method", current.method)) +
      paymentRow({ ...current, kind: current.kind || "payment" }) + '</section>',
    totals:
      '<section class="totals">' +
      row(s.transaction_type === "WALK_IN" ? "Grand Total" : "Total Charge", money(s.total_bill)) +
      row(current.kind === "DEPOSIT" || current.kind === "dp" ? "Deposit Paid" : "Total Paid", money(s.total_paid)) +
      row("Outstanding Balance", money(s.outstanding_balance)) +
      '</section><div class="payment-status"><strong>' + esc(statusTitle) + '</strong>' +
      '<small>Payment Status: ' + esc(s.payment_status) + '</small></div>',
    footer:
      "<footer>" +
      '<section class="payment-note"><h2>CATATAN</h2><p>Pembayaran yang telah diterima ' +
      '<strong><em>tidak dapat dibatalkan maupun dikembalikan</em></strong> dengan alasan apa pun.</p></section>' +
      '<strong>' + esc(thankYou) + '</strong>' +
      "<br><small>Printed request #" +
      esc(data.print_no) +
      "</small></footer>",
  };

  const testBanner = s.is_test_print === true
    ? '<div class="test-receipt-banner">TEST PRINT · DEMO<br>NOT A VALID RECEIPT</div>'
    : '';
  return '<article class="receipt">' + testBanner + blocks.map((key) => content[key]).join("") + "</article>";
}

/** Master 58mm: frozen payment snapshots, never today's guest/room details. */
const masterMoney=(v:number)=>'Rp'+new Intl.NumberFormat('id-ID').format(v);
function masterTime(raw:unknown){
  if(typeof raw!=='string'||!Number.isFinite(Date.parse(raw)))return {date:'-',time:'-'};
  const d=new Date(raw);
  return {date:new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',weekday:'long'}).format(d)+', '+new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',day:'2-digit',month:'2-digit',year:'numeric'}).format(d),
    time:new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d).replace(':','.')+' WIB'};
}
export function masterReceiptHtml(data:ReceiptPrintData,compact?:CompactExtraGuestPrint|CompactStayTimePrint){
  receiptHtml(data); // Preserve the original financial/template guards.
  if(compact)('kind' in compact ? compactStayTimeReceiptHtml(data,compact) : compactExtraGuestReceiptHtml(data,compact));
  const s=data.receipt_snapshot,c=s.current_payment??{},room=s.room??{},guest=s.guest??{};
  const history:JsonRecord[]=Array.isArray(s.payment_history)?s.payment_history:[];
  const labels:Record<string,string>={extra_guest:'TAMBAH TAMU',room_transfer:'PINDAH KAMAR',extend:'EXTEND',overtime:'OVERTIME'};
  const charge=String(c.charge_kind??''),booking=s.transaction_type==='BOOKING',dp=['dp','DEPOSIT'].includes(c.kind);
  if(charge&&!Object.prototype.hasOwnProperty.call(labels,charge))throw Error('Jenis biaya struk tidak dikenal.');
  const amount=Number(c.amount),bill=Number(s.total_bill),paid=Number(s.total_paid),remaining=Number(s.outstanding_balance),refund=Number(s.refund_total??0),net=bill-remaining;
  if(![amount,bill,paid,remaining,refund].every(n=>Number.isSafeInteger(n)&&n>=0)||amount<=0||remaining>bill)throw Error('Nominal snapshot struk belum valid.');
  if(s.total_paid_basis==='gross'?paid-refund!==net:s.total_paid_basis==='net'?paid!==net:paid!==net&&paid-refund!==net)throw Error('Total pembayaran/refund snapshot tidak cocok.');
  const full=remaining===0&&['PAID','PAID IN FULL'].includes(s.payment_status);
  const priorDp=history.filter(h=>['dp','DEPOSIT'].includes(h.kind)).reduce((n,h)=>n+Number(h.amount),0);
  if(!Number.isSafeInteger(priorDp)||priorDp<0)throw Error('Nominal DP tidak valid.');
  const title=charge?labels[charge]:!booking?'CHECK-IN':full&&!history.length?'BOOKING LUNAS':dp?'BOOKING DP':full&&priorDp>0?'PELUNASAN BOOKING':'BOOKING';
  const display=(v:unknown)=>v===null||v===undefined||String(v).trim()===''?'-':String(v);
  const pair=(k:string,v:unknown)=>row(k,display(v));
  const cost=(k:string,v:number,zero=false)=>{if(!Number.isSafeInteger(v)||v<0)throw Error('Nominal rincian tidak valid.');return pair(k,zero&&v===0?'-':masterMoney(v));};
  const time=(k:string,raw:unknown)=>{const t=masterTime(raw);return '<div class="master-time"><b>'+esc(k)+'</b><small>'+esc(t.date)+'</small><strong>'+esc(t.time)+'</strong></div>';};
  let info=pair('Nama Tamu',guest.name??guest.full_name??s.guest_name);
  if(!charge)info+=pair('No. WhatsApp',guest.phone??s.guest_phone);
  const walkInRoom=s.transaction_type==='WALK_IN'&&!charge;
  info+=pair('Tipe Kamar',room.type)+(walkInRoom?'':pair('No. Kamar',room.number));
  const ci=s.actual_check_in??s.scheduled_check_in,co=s.estimated_check_out??s.scheduled_check_out??s.actual_check_out;
  const roomCell='<div class="master-time master-room"><b>No. Kamar</b><strong>'+esc(display(room.number))+'</strong></div>';
  let times=(walkInRoom?roomCell:time('Check-in',ci))+time('Check-out',co),details='',scope='';
  const same=compact&&('kind' in compact?compact.kind===charge:charge==='extra_guest');
  const eventTotal=same?compact.chargeTotal:null;
  if(!charge){
    const eg=Number(s.extra_guest_charge??0),rt=Number(s.room_transfer_charge??0),et=Number(s.extend_charge??0),ot=Number(s.overtime_charge??0);
    const season=String(s.day_mode??s.season??'').toLowerCase();
    info+=pair('Paket',display(s.package).replace(/^Paket\s+/i,''))+pair('Season',season==='weekday'?'Weekday':season==='weekend'?'Weekend':'-')+pair('Jumlah Tamu',Number.isSafeInteger(s.guest_count)&&s.guest_count>0?s.guest_count+' Orang':'-');
    details=cost('Harga Kamar',bill-eg-rt-et-ot)+cost('Tamu Tambahan',eg,true);
    for(const [k,v] of [['Pindah Kamar',rt],['Extend',et],['Overtime',ot]] as const)if(v)details+=cost(k,v);
    details+=cost('Total Tagihan',bill);
    if(booking&&(dp||priorDp>0))details+=cost('DP Diterima',priorDp+(dp?amount:0));
    if(booking&&!dp&&priorDp>0)details+=cost('Pelunasan',amount);
    if(history.length||net!==amount||refund)details+=cost('Total Dibayar',net);
    if(refund)details+=cost('Refund',refund);
    details+=cost('Sisa Tagihan',remaining);
    const other=history.filter(h=>!booking||!['dp','DEPOSIT'].includes(h.kind));
    if(other.length)details+='<div class="master-history"><b>Riwayat pembayaran saat terbit</b>'+other.map(h=>cost(String(h.method??'Pembayaran'),Number(h.amount))).join('')+'</div>';
  }else{
    if(charge==='extra_guest'){
      const x=compact&&!('kind' in compact)?compact:undefined;
      info+=pair('Tamu sebelumnya',x?(x.currentGuestCount-x.addedCount)+' Orang':'-')+pair('Tamu tambahan',x?x.addedCount+' Orang':'-')+
        pair('Jumlah tamu sekarang',x?x.currentGuestCount+' Orang':Number.isSafeInteger(s.guest_count)&&s.guest_count>0?s.guest_count+' Orang':'-');
      if(x){
        const n=Math.max(x.currentGuestCount-2,0)-Math.max(x.currentGuestCount-x.addedCount-2,0);
        if(n>0&&Number.isSafeInteger(x.chargeTotal/n))info+=pair('Tarif per orang',masterMoney(x.chargeTotal/n));
      }
    }
    if(charge==='extend'){
      const x=compact&&'kind' in compact?compact:undefined;
      info+=pair('Paket',display(s.package).replace(/^Paket\s+/i,''))+pair('Paket tambahan',display(x?.extendPackage).replace(/^Paket\s+/i,''));
      const m=x?.previousDeadline?Math.floor((Date.parse(x.newDeadline)-Date.parse(x.previousDeadline))/60000):0;
      info+=pair('Durasi tambahan',Number.isFinite(m)&&m>0?Math.floor(m/60)+' Jam '+m%60+' Menit':'-');
      times=x?.previousDeadline&&Number.isFinite(m)&&m>0
        ?time('CO Lama',x.previousDeadline)+time('CO Baru',x.newDeadline)
        :time('Check-out',co)+time('Extend',c.created_at);
    }
    if(charge==='overtime'){
      const x=compact&&'kind' in compact?compact:undefined;
      const deadline=x?.newDeadline??co;
      const m=typeof deadline==='string'?Math.floor((Date.parse(c.created_at)-Date.parse(deadline))/60000):NaN;
      info+=pair('Keterlambatan tercatat',Number.isFinite(m)&&m>=0?m+' Menit':'-')+pair('Toleransi','15 Menit');
      const breakdown=eventTotal!==null?recordedOvertimeBreakdown(eventTotal,x?.billedHours):null;
      if(breakdown)info+=pair('Overtime tertagih',breakdown.hours+' Jam');
      info+=breakdown?cost('Tarif per jam',breakdown.hourlyRate):pair('Tarif per jam','-');
      times=time('Check-out',deadline)+time('Overtime',c.created_at);
    }
    if(charge==='room_transfer')info+=pair('Paket',display(s.package).replace(/^Paket\s+/i,''))+pair('Kamar asal',s.room_transfer?.source_room)+pair('Kamar tujuan',s.room_transfer?.target_room);
    details=cost(({extra_guest:'Tamu Tambahan',room_transfer:'Biaya Pindah Kamar',extend:'Biaya Extend',overtime:'Biaya Overtime'} as Record<string,string>)[charge]!,amount);
    if(eventTotal!==null&&eventTotal!==amount)details+=cost('Total biaya tambahan',eventTotal);
    if(same&&compact.paymentCount>1)scope='Pembayaran terbagi menjadi '+compact.paymentCount+' struk.';
  }
  const status=charge?(eventTotal===amount&&refund===0?'PAID IN FULL':'RECEIVED'):full?'PAID IN FULL':dp&&refund===0?'DOWN PAYMENT':display(s.payment_status);
  const issued=masterTime(c.created_at),copyNo=Number(data.print_no);
  const copy=Number.isInteger(copyNo)&&copyNo>1?'<b class="copy">SALINAN '+(copyNo-1)+'/COPY '+(copyNo-1)+'</b>':'';
  return '<article class="receipt"><div class="master-ticket">'+
    (s.is_test_print===true?'<div class="test-receipt-banner">TEST PRINT · DEMO<br>NOT A VALID RECEIPT</div>':'')+
    '<header><img class="thermal-logo" src="'+esc(thermalLogo)+'" alt="Baturaden 25 Homestay — DAILY &amp; WEEKLY" width="1239" height="496" loading="eager" decoding="sync"><div class="master-address">Jl. Baturaden Raya No. 25</div>'+copy+'</header>'+
    '<hr><h1>BUKTI PEMBAYARAN<br>'+esc(title)+'</h1><div class="master-trx">'+esc(s.registration_number)+'</div><div class="master-issued">'+esc(issued.date+' '+issued.time)+'</div><hr class="master-id-divider">'+info+
    '<div class="master-times">'+times+'</div><h2 class="master-bar">DETAIL PEMBAYARAN</h2>'+details+
    '<div class="master-total"><b>'+(history.length&&!charge?'DIBAYAR SAAT INI':'TOTAL DIBAYAR')+'</b><strong>'+esc(masterMoney(amount))+'</strong></div>'+
    pair('Metode Bayar',String(c.method??'-').toUpperCase())+pair('Payment Status',status)+pair('Served by',s.served_by?.name)+
    '<div class="master-meta">Print #'+esc(data.print_no)+'</div>'+
    (scope?'<p class="master-scope">'+esc(scope)+'</p>':'')+
    '<footer><strong>'+(booking?'Thank you for your booking':'Thank you for your visit')+'</strong><br><em>Kritik &amp; Saran:</em><br><em>hello@baturaden25.com</em></footer></div></article>';
}

export function openReceiptPrintWindow() {
  // Open synchronously on the user click, before any asynchronous RPC.
  // A blocked popup must not consume a receipt print-request number.
  const popup = window.open("", "_blank", "width=420,height=720");
  if (!popup) throw new Error("Print preview was blocked by the browser");
  popup.opener = null;
  popup.document.write("<!doctype html><title>Preparing receipt…</title><p>Preparing receipt…</p>");
  popup.document.close();
  return popup;
}
async function waitForReceiptAssets(popup: Window) {
  await Promise.all(Array.from(popup.document.images).map(async (image) => {
    if (!image.complete) {
      await new Promise<void>((resolve, reject) => {
        image.addEventListener("load", () => resolve(), { once: true });
        image.addEventListener("error", () => reject(new Error("Logo struk gagal dimuat.")), { once: true });
      });
    }
    if (typeof image.decode === "function") await image.decode();
  }));
  if (popup.document.fonts) await popup.document.fonts.ready;
}

const RECEIPT_PAGE_FALLBACK_MM = 200;
function receiptPageLengthMm(heightPx: number, pxPerMm: number) {
  const measured = heightPx / pxPerMm + 3.5;
  const safe = Number.isFinite(measured) && measured > 0 ? measured : RECEIPT_PAGE_FALLBACK_MM;
  return Math.min(1000, Math.max(25, Math.ceil(safe * 10) / 10));
}

export async function openReceiptPrintPreview(
  receipts: ReceiptPrintData[], popup: Window, compact?: CompactExtraGuestPrint | CompactStayTimePrint,
): Promise<void> {
  if (popup.closed) throw new Error("Print preview was closed before it was ready");
  // EPPOS PLUS POS58L: 58 mm roll with a conservative 48 mm print area.
  // Explicit content-based page lengths avoid fixed/A4 driver stock creating
  // a long blank tail. A driver that ignores custom CSS sizes still needs its
  // 58 mm roll/variable-length preset; JavaScript cannot change Windows drivers.
  const css =
    `*{box-sizing:border-box}
    html,body{width:58mm;max-width:58mm;min-width:58mm}
    body{margin:0;background:#fff;color:#000;font:10px/1.3 Arial,sans-serif}
    .receipt{width:48mm;max-width:48mm;margin:0 auto;padding:2mm 1mm 3mm;break-after:auto;page-break-after:auto;overflow-wrap:anywhere}
    .test-receipt-banner{border:2px solid #000;text-align:center;font-size:11px;font-weight:900;line-height:1.35;padding:2mm;margin:0 0 2mm}
    header{text-align:center;display:grid;gap:1px;padding-bottom:1mm}
    .thermal-logo{display:block;width:40mm;max-width:100%;height:auto;max-height:21mm;object-fit:contain;margin:0 auto 1mm;break-inside:avoid}
    header strong{font-size:14px;line-height:1.15}header span{font-size:9px}
    header .thermal-contact,header .thermal-contact~span{font-size:10px;line-height:1.25;color:#000;text-align:center}
    .copy{margin-top:2mm;font-size:11px;border:1px solid #000;padding:1mm}
    .row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:2mm;margin:1mm 0}
    .row strong{text-align:right;overflow-wrap:anywhere}
    h1,h2{font-size:10px;margin:1.5mm 0 1mm;letter-spacing:.3px}h1{text-align:center}
    hr{border:0;border-top:1px dashed #000;margin:2mm 0}
    .description{width:100%;table-layout:fixed;border-collapse:collapse;margin:2mm 0;font-size:9px}
    .item-col{width:38%}.package-col{width:28%}.amount-col{width:34%}
    .description th{font-size:8px;text-align:left;border-top:1px dashed #000;border-bottom:1px dashed #000;padding:1.5mm 0}
    .description td{vertical-align:top;padding:1.5mm .5mm 1.5mm 0;overflow-wrap:anywhere}
    .description th:last-child,.description .amount{text-align:right;padding-right:0;font-variant-numeric:tabular-nums}
    .description small{display:block;font-size:8px}.description tbody{border-bottom:1px dashed #000}
    .payment-section{border-bottom:1px dashed #000;padding-bottom:1mm}
    .payment{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:1px 2mm;margin:1.5mm 0}
    .payment strong{text-align:right;font-variant-numeric:tabular-nums}.payment small{grid-column:1/3;font-size:8px}
    .current-payment h2{font-weight:800}.totals{padding:1mm 0;border-bottom:1px dashed #000}
    .totals .row:first-child{font-size:11px}.totals .row:first-child span{font-weight:bold}
    .payment-status{text-align:center;border-top:2px solid #000;border-bottom:2px solid #000;padding:2mm 0;margin:2mm 0;break-inside:avoid}
    .payment-status strong{display:block;font-size:14px;line-height:1.2;font-weight:900;letter-spacing:.5px}
    .payment-status small{display:block;margin-top:.5mm;font-size:8px}
    footer{text-align:center;border-top:1px dashed #000;padding-top:2mm;margin-top:2mm;break-inside:avoid}
    footer strong{font-size:10px}footer small{font-size:8px}
    footer .payment-note{text-align:left;font-size:10px;line-height:1.35;margin:0 0 2mm}
    footer .payment-note h2{font-size:10px;font-weight:700;margin:0 0 1mm}
    footer .payment-note p{margin:0}
    footer .payment-note strong em{font-weight:700;font-style:italic}
    .compact-extra-guest .row{margin:1.1mm 0}
    .compact-extra-guest h1{font-size:11px;letter-spacing:.2px;margin:2mm 0}
    .compact-extra-guest .compact-paid{margin-top:2mm;padding:2mm 0;border-top:1px dashed #000;border-bottom:2px solid #000;font-size:12px;font-weight:800}
    .compact-extra-guest .compact-paid strong{font-size:12px}
    .compact-extra-guest .compact-note{font-size:8px;line-height:1.35;margin:1.5mm 0}
    .compact-extra-guest footer{margin-top:1mm;border-top:0;padding-top:1mm}
    .compact-extra-guest footer strong{font-size:10px}
    .compact-stay-time .row{margin:1.1mm 0}
    .compact-stay-time h1{font-size:11px;letter-spacing:.2px;margin:2mm 0}
    .compact-stay-time .compact-paid{margin-top:2mm;padding:2mm 0;border-top:1px dashed #000;border-bottom:2px solid #000;font-size:12px;font-weight:800}
    .compact-stay-time .compact-note{font-size:8px;line-height:1.35;margin:1.5mm 0}
    .compact-stay-time footer{margin-top:1mm;border-top:0;padding-top:1mm}
    .compact-stay-time footer strong{font-size:10px}
    @font-face{font-family:B25Roboto;src:url('/fonts/pdf/roboto-latin-400-normal.ttf') format('truetype');font-weight:400;font-display:swap}
    @font-face{font-family:B25Roboto;src:url('/fonts/pdf/roboto-latin-700-normal.ttf') format('truetype');font-weight:700;font-display:swap}
    @font-face{font-family:B25Lato;src:url('/fonts/pdf/Lato-Italic.ttf') format('truetype');font-style:italic;font-weight:400;font-display:swap}
    @font-face{font-family:B25Lato;src:url('/fonts/pdf/Lato-BoldItalic.ttf') format('truetype');font-style:italic;font-weight:700;font-display:swap}
    .master-ticket{width:44mm;margin:auto;font:10px/1.17 B25Roboto,Arial,sans-serif}
    .master-ticket header{padding:0;gap:0}.master-ticket .thermal-logo{width:34mm;margin:0 auto .6mm}
    .master-ticket hr{margin:.9mm 0}.master-ticket .master-id-divider{border:0;border-top:2px solid #000}.master-ticket h1{font-size:12px;line-height:1.16;margin:.8mm 0 .4mm;letter-spacing:0}
    .master-address{font-size:9px;line-height:1.15;text-align:center}
    .master-trx{text-align:center;font-family:'Courier New',monospace;font-weight:700;font-size:11px;letter-spacing:.35px}
    .master-issued{text-align:center;font-size:8.5px;line-height:1.17;margin-top:.35mm}
    .master-ticket .row{grid-template-columns:minmax(0,1fr) minmax(0,1.14fr);gap:1mm;margin:.35mm 0}
    .master-times{display:grid;grid-template-columns:1fr 1fr;gap:1mm;text-align:center;border-top:1px solid #000;border-bottom:1px solid #000;padding:1mm 0;margin:1mm 0}
    .master-time b,.master-time small,.master-time strong{display:block}.master-time small{font-size:8px;white-space:nowrap}.master-time strong{font-size:13px;line-height:1.25}.master-room strong{font-size:24px;line-height:1.25;font-weight:800;margin-top:1mm}
    .master-bar{background:#000;color:#fff;text-align:center;padding:.7mm 0;margin:1mm 0 .6mm;font-size:10px;letter-spacing:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}
    .master-total{border-top:1px dashed #000;border-bottom:1px solid #000;text-align:center;padding:1mm 0;margin:1mm 0;break-inside:avoid}
    .master-total b,.master-total strong{display:block}.master-total strong{font-size:21px;line-height:1.1}
    .master-meta,.master-scope,.master-history{font-size:8.5px;overflow-wrap:anywhere}.master-scope{margin:.6mm 0}
    .master-history{margin-top:.8mm;border-top:1px dashed #000;padding-top:.6mm}
    .master-ticket footer{border-top:2px solid #000;margin-top:1mm;padding-top:.8mm;font-size:9px;line-height:1.17}.master-ticket footer strong{font-size:10px}.master-ticket footer em{font-family:B25Lato,Arial,sans-serif;font-weight:400;font-style:italic;color:#000}
    `;
  popup.document.write(
    '<!doctype html><html><head><meta charset="utf-8"><title>Payment Receipt</title><style>' +
      css +
      "</style></head><body>" +
      receipts.map(receipt => masterReceiptHtml(receipt, compact)).join("") +
      "</body></html>",
  );
  popup.document.close();
  await waitForReceiptAssets(popup);
  if (popup.closed) throw new Error("Print preview was closed before it was ready");
  await new Promise<void>((resolve) => {
    popup.requestAnimationFrame(() => popup.requestAnimationFrame(() => resolve()));
  });
  if (popup.closed) throw new Error("Print preview was closed before it was ready");

  const probe = popup.document.createElement("div");
  probe.style.cssText = "position:absolute;left:-1000mm;top:0;width:100mm;height:1mm;padding:0;border:0;margin:0;visibility:hidden;pointer-events:none";
  popup.document.body.appendChild(probe);
  const probeWidth = probe.getBoundingClientRect().width;
  probe.remove();
  const pxPerMm = Number.isFinite(probeWidth) && probeWidth > 0 ? probeWidth / 100 : 96 / 25.4;
  const articles = Array.from(popup.document.querySelectorAll<HTMLElement>("article.receipt"));
  const pageRules: string[] = [];
  for (const [index, article] of articles.entries()) {
    const pageName = `ticket_${index}`;
    const pageLength = receiptPageLengthMm(article.getBoundingClientRect().height, pxPerMm);
    article.style.page = pageName;
    article.style.setProperty("break-after", "auto");
    article.style.setProperty("page-break-after", "auto");
    pageRules.push(`@page ${pageName}{size:58mm ${pageLength}mm;margin:0}`);
  }
  const pageStyle = popup.document.createElement("style");
  pageStyle.textContent = `@media print{${pageRules.join("")}}`;
  popup.document.head.appendChild(pageStyle);
  if (popup.closed) throw new Error("Print preview was closed before it was ready");
  popup.focus();
  popup.print();
}
/**
 * Harmless local 58mm printer test: no customer data, Supabase read, receipt RPC,
 * print-request counter, payment or transaction mutation. The real print button
 * remains gated by all three existing feature flags.
 */
export async function printReceiptSelfTest(): Promise<void> {
  const popup = openReceiptPrintWindow();
  try {
    const demo: ReceiptPrintData = {
      print_request_id: 'LOCAL-TEST-NOT-STORED',
      print_no: 1,
      copy_label: '',
      status: 'TEST_ONLY',
      template_snapshot: {
        language: 'en',
        paper_width_mm: 58,
        blocks: [
          'header', 'transaction_details', 'description',
          'payment_history', 'current_payment', 'totals', 'footer',
        ].map(key => ({ key })),
        header: { title: 'Baturaden 25 Homestay' },
        footer: { thank_you: 'Thank you for your visit' },
      },
      receipt_snapshot: {
        is_test_print: true,
        transaction_type: 'WALK_IN',
        registration_number: 'TEST-PRINT-001',
        payment_reference: 'DEMO-REFERENCE',
        served_by: { name: 'Printer Self-Test' },
        room: { number: '09', type: 'Standard' },
        package: 'Paket 2 Jam',
        actual_check_in: 'TEST ONLY',
        actual_check_out: 'TEST ONLY',
        total_bill: 80000,
        total_paid: 80000,
        outstanding_balance: 0,
        payment_status: 'PAID IN FULL',
        current_payment: {
          kind: 'FINAL_PAYMENT', amount: 80000, method: 'Cash', created_at: 'DEMO',
        },
        payment_history: [],
      },
    };
    await openReceiptPrintPreview([demo], popup);
  } catch (error) {
    if (!popup.closed) popup.close();
    throw error;
  }
}

export async function prepareReceiptPrint(paymentId: string, requestKey: string = crypto.randomUUID()) {
  if (!featureFlags.receipt58mm) throw new Error("Cetak struk 58mm belum diaktifkan.");
  const issued = await rpc("issue_payment_receipt", { _payment_id: paymentId });
  if (issued.error) throw new Error(issued.error.message);
  const print = await rpc("request_receipt_print", {
    _receipt_id: issued.data,
    _idempotency_key: requestKey,
  });
  if (print.error) throw new Error(print.error.message);
  const data = print.data as ReceiptPrintData | null;
  if (!data?.print_request_id || !data.receipt_snapshot || !data.template_snapshot) {
    throw new Error("Data struk dari server belum lengkap.");
  }
  return data;
}

export async function receiptPaymentIds(transactionNumber: string): Promise<string[]> {
  if (!featureFlags.receipt58mm) throw new Error("Cetak struk 58mm belum diaktifkan.");
  const transaction = await supabase.from('transactions').select('id')
    .eq('transaction_number', transactionNumber).single();
  if (transaction.error) throw new Error(transaction.error.message);
  const ids: string[] = [];
  for (let offset = 0; ; offset += 200) {
    const payments = await supabase.from('payments').select('id')
      .eq('transaction_id', transaction.data.id)
      .order('created_at', { ascending: true }).order('id', { ascending: true })
      .range(offset, offset + 199);
    if (payments.error) throw new Error(payments.error.message);
    ids.push(...payments.data.map((payment) => payment.id));
    if (payments.data.length < 200) break;
  }
  if (!ids.length) throw new Error('Pembayaran transaksi belum tersedia untuk dicetak.');
  return ids;
}

export async function printReceiptBatch(
  paymentIds: string[], popup: Window, keys: Map<string, string>,
) {
  if (!featureFlags.receipt58mm) throw new Error("Cetak struk 58mm belum diaktifkan.");
  if (!paymentIds.length) throw new Error('Tidak ada pembayaran untuk dicetak.');
  const receipts: ReceiptPrintData[] = [];
  for (const id of paymentIds) {
    if (!keys.has(id)) keys.set(id, crypto.randomUUID());
    receipts.push(await prepareReceiptPrint(id, keys.get(id)!));
  }
  await openReceiptPrintPreview(receipts, popup);
  // Browser print() cannot confirm a physical print or distinguish cancellation.
  const results = await Promise.all(receipts.map((receipt) => rpc('record_receipt_print_result', {
    _print_request_id: receipt.print_request_id, _status: 'PRINT_DIALOG_OPENED',
  })));
  const failure = results.find((result) => result.error)?.error;
  if (failure) throw new Error(failure.message);
  keys.clear();
}
