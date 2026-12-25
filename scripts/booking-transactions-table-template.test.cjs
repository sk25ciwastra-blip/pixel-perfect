const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const booking = readFileSync('src/routes/booking.tsx','utf8');
const bookCss = readFileSync('src/components/booking-transaksi-table.css','utf8');
const txCss = readFileSync('src/components/transaksi-warm.css','utf8');
const cards = booking.slice(booking.indexOf('function baris('), booking.indexOf('  const cocokFilter = '));
const groups = booking.slice(booking.indexOf('  const bookingTerfilter ='), booking.indexOf('      {transferBooking && canTransferBooking'));

test('Booking list is now a readable operational card list, not a wide transaction table',()=>{
  assert.match(booking,/import '@\/components\/transaksi-warm.css'/);
  assert.match(booking,/import '@\/components\/booking-transaksi-table.css'/);
  assert.match(booking,/className="tx-warm tx-table-page bk-table-page"/);
  assert.match(cards,/className="bk-card-list" role="list"/);
  assert.match(cards,/<article key=\{booking\.id\} role="listitem" className="bk-booking-card"/);
  for(const label of ['TIPE KAMAR','NAMA TAMU','ID TRANSAKSI','PAKET','CHECK-IN · WIB','CHECK-OUT · WIB',
    'Rincian Pembayaran','TOTAL TAGIHAN','METODE','SUDAH DITERIMA','SISA TAGIHAN','AKSI BOOKING']) {
    assert.ok(cards.includes(label),'Missing accessible and visible label: '+label);
  }
  assert.doesNotMatch(cards,/<table|<colgroup|<thead|<tbody|<tr|<td|<th/);
  assert.doesNotMatch(cards,/tx-table-scroll|bk-table-scroll|overflow-x/);
  for(const label of ['Akan Datang / Menunggu Check-in','Perlu Tindakan']) assert.ok(groups.includes(label),label);
  assert.doesNotMatch(groups,/JudulJumlah label="Riwayat"/);
});

test('Only still-Booking transactions appear; expired Booking remains under Perlu Tindakan',()=>{
  assert.match(booking,/const bookingTerfilter = transactions\.rows\.filter\(\(b\) => b\.status === 'booking' && cocokJadwal\(b\) && cocokFilter\(b\)\)/);
  assert.match(cards,/const sorted = isi\.filter\(\(booking\) => booking\.status === 'booking'\)\.sort\(/);
  assert.match(groups,/const tampilBookingIds = \[\.\.\.akanDatang, \.\.\.perluTindakan\]\.map\(\(booking\) => booking\.id\)/);
  assert.match(groups,/kind === 'late' \|\| kind === 'action' \|\| kind === 'verify'/);
  assert.doesNotMatch(groups,/const riwayat = transactions\.rows\.filter|baris\(riwayat\)/);
  assert.match(cards,/statusLabel = booking\.status === 'booking' \? arrival\.label/);
  assert.match(cards,/data-mode=\{statusMode\} data-status=\{booking\.status\}/);
  assert.doesNotMatch(booking,/\.update\(|\.insert\(|\.delete\(/);
});

test('Booking card highlights readable dates, room, ID, status and real payment information',()=>{
  assert.match(cards,/booking\.status === 'booking' \? booking\.scheduled_check_in : booking\.started_at/);
  assert.match(cards,/booking\.status === 'booking' \? booking\.scheduled_check_out : booking\.status === 'check_out' \? booking\.checked_out_at : booking\.ends_at/);
  assert.match(cards,/timeZone:'Asia\/Jakarta'/);
  assert.match(cards,/className="bk-card-room-number"/);
  assert.match(cards,/className="bk-card-number"/);
  assert.match(cards,/className="tx-trx-link"/);
  assert.match(cards,/setDetailBookingId\(booking\.id\)/);
  assert.match(cards,/paymentInfo\?\.label \?\? 'BELUM BAYAR'/);
  assert.match(cards,/rupiah\(dibayar\)/);
  assert.match(cards,/rupiah\(sisa\)/);
  assert.match(cards,/booking\.price_snapshot === null \? '—' : rupiah\(Number\(booking\.price_snapshot\)\)/);
  assert.match(cards,/payments\.error/);
  assert.match(cards,/payments\.loading/);
  assert.match(cards,/!ringkasanMetodeBooking/);
  assert.match(cards,/Data pembayaran tidak tersedia/);
  assert.match(cards,/Pembayaran belum dapat diverifikasi/);
});

test('Original Check-in, WhatsApp, transfer, Owner management and historical actions stay guarded',()=>{
  assert.match(cards,/openWhatsApp\(guest\.phone, pesan\)/);
  assert.match(cards,/openRoomTransfer\(booking\.id\)/);
  assert.match(cards,/openCheckIn\(booking\.id\)/);
  assert.match(cards,/openAdminBooking\(booking\.id\)/);
  assert.match(cards,/setHistoricalBookingId\(booking\.id\)/);
  assert.match(cards,/arrival\.kind === 'action' \|\| arrival\.kind === 'verify'/);
  assert.match(cards,/disabled=\{payments\.loading \|\| Boolean\(payments\.error\)\}/);
  for(const label of ['WhatsApp','Ubah Booking','Check-in','Batalkan','Selesaikan Historis','Detail'])assert.ok(cards.includes(label),'Lost action '+label);
  assert.match(booking,/Ubah Booking Sebelum Check-in/);
  assert.match(booking,/OwnerBookingHistoricalCorrection/);
  assert.match(booking,/recordTransactionPaymentCombined/);
  assert.match(booking,/rincianPembayaranBooking/);
  assert.match(booking,/isTraining/);
});

test('Payment footer is read-only, filtered and never silently accepts partial ledger data',()=>{
  assert.match(booking,/summarizeTransactionPayments\(payments\.rows\.filter\(\(p\) => ids\.has\(p\.transaction_id\)\)\)/);
  assert.match(booking,/totalVisibleTransactionPayments\(tampilBookingIds, ringkasanMetodeBooking\)/);
  assert.match(booking,/payments\.rows\.length >= 1000 \|\| transactions\.rows\.length >= 1000/);
  assert.match(groups,/Total Pembayaran Booking/);
  for(const method of ['cash','qris','transfer','total'])assert.ok(groups.includes('totalPembayaranBooking.'+method),method);
  assert.match(groups,/Ringkasan pembayaran belum dapat diverifikasi lengkap/);
  assert.match(groups,/Bukan penerimaan sesi kas atau omzet harian/);
});

test('Card uses Tim & Akses typography, high contrast, responsive layouts and no horizontal scroll',()=>{
  assert.match(bookCss,/\.bk-table-page \.bk-section-header h2 \{[\s\S]*?color:#f6e9d2/);
  assert.match(bookCss,/\.bk-table-page \.bk-date-heading \{[\s\S]*?color:#2c241a/);
  assert.match(bookCss,/\.bk-table-page \.bk-card-room-description strong \{[\s\S]*?font-size:18px/);
  assert.match(bookCss,/\.bk-table-page \.bk-card-guest strong \{[\s\S]*?font-size:17px/);
  assert.match(bookCss,/\.bk-table-page \.bk-card-time strong \{[\s\S]*?font-size:21px/);
  assert.match(bookCss,/\.bk-table-page \.bk-booking-card \{[\s\S]*?max-width:100%/);
  assert.match(bookCss,/\.bk-table-page \.bk-card-list \{[\s\S]*?minmax\(0,1fr\)/);
  assert.match(bookCss,/\.bk-card-money-grid \{[\s\S]*?repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(bookCss,/@media\(max-width:900px\)/);
  assert.match(bookCss,/@media\(max-width:580px\)/);
  assert.match(bookCss,/@media\(max-width:360px\)/);
  assert.match(bookCss,/@media\(prefers-reduced-motion:reduce\)/);
  assert.doesNotMatch(bookCss,/overflow-x\s*:\s*auto|min-width\s*:\s*1550px|table-layout\s*:\s*fixed/);
  assert.match(bookCss,/\.bk-card-number \.tx-trx-link:is\(:hover,:focus-visible\) \{[\s\S]*?text-decoration:none/);
  assert.match(txCss,/\.tx-payments-summary-grid/);
});
