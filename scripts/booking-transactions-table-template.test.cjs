const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const booking = readFileSync('src/routes/booking.tsx','utf8');
const bookCss = readFileSync('src/components/booking-transaksi-table.css','utf8');
const txCss = readFileSync('src/components/transaksi-warm.css','utf8');
const table = booking.slice(booking.indexOf('function baris('),booking.indexOf('  const cocokFilter = '));
const groups = booking.slice(booking.indexOf('  const bookingTerfilter ='),booking.indexOf('      {transferBooking && canTransferBooking'));

test('Booking uses transaction-table style with grouped views',()=>{
  assert.match(booking,/import '@\/components\/transaksi-warm.css'/);
  assert.match(booking,/import '@\/components\/booking-transaksi-table.css'/);
  assert.match(booking,/className="tx-warm tx-table-page bk-table-page"/);
  assert.match(table,/<table className="tx-table bk-table">/);
  assert.match(table,/<div className="tx-table-scroll bk-table-scroll" role="region" tabIndex=\{0\}/);
  for(const title of ['Tipe Kamar','No. Kamar','Nama Tamu','ID Transaksi','Paket','Check-in','Check-out','Pembayaran','Nominal','Status','Aksi']){
    assert.ok(table.includes('<th scope="col">'+title+'</th>'), 'Missing header '+title);
  }
  assert.equal((table.match(/<th scope="col">/g)||[]).length,11);
  assert.match(table,/<tbody>\{group\.bookings\.map/);
  assert.doesNotMatch(table,/<ul className="divide-y/);
  for(const label of ['Akan Datang / Menunggu Check-in','Perlu Tindakan']) assert.ok(groups.includes(label),label);
  assert.doesNotMatch(groups, /JudulJumlah label="Riwayat"/);
  assert.doesNotMatch(groups, /baris\(riwayat\)/);
  assert.match(groups,/bookingArrival\(b, sekarang\)/);
});

test('Booking displays actual versus scheduled CI CO and status from server',()=>{
  assert.match(table,/booking\.status === 'booking' \? booking\.scheduled_check_in : booking\.started_at/);
  assert.match(table,/booking\.status === 'booking' \? booking\.scheduled_check_out : booking\.status === 'check_out' \? booking\.checked_out_at : booking\.ends_at/);
  assert.match(table,/booking\.status === 'booking' \? arrival\.label/);
  assert.match(table,/booking\.status === 'check_out' \? 'SELESAI'/);
  assert.match(table,/data-mode=\{statusMode\}/);
  assert.match(table,/booking\.transaction_number/);
  assert.match(table,/setDetailBookingId\(booking\.id\)/);
  assert.doesNotMatch(booking,/\.update\(|\.insert\(|\.delete\(/);
});

test('Retain all original guarded Booking actions',()=>{
  assert.match(table,/openWhatsApp\(guest\.phone, pesan\)/);
  assert.match(table,/openRoomTransfer\(booking\.id\)/);
  assert.match(table,/openCheckIn\(booking\.id\)/);
  assert.match(table,/openAdminBooking\(booking\.id\)/);
  assert.match(table,/setHistoricalBookingId\(booking\.id\)/);
  assert.match(table,/arrival\.kind === 'action' \|\| arrival\.kind === 'verify'/);
  assert.match(table,/disabled=\{payments\.loading \|\| Boolean\(payments\.error\)\}/);
  assert.match(booking,/isTraining/);
  assert.match(booking,/Pindah Kamar Sebelum Check-in/);
  assert.match(booking,/OwnerBookingHistoricalCorrection/);
  assert.match(booking,/recordTransactionPaymentCombined/);
  assert.match(booking,/rincianPembayaranBooking/);
});

test('Payment methods and footer are read-only and correctly scoped',()=>{
  assert.match(booking,/summarizeTransactionPayments\(payments\.rows\.filter\(\(p\) => ids\.has\(p\.transaction_id\)\)\)/);
  assert.match(booking,/totalVisibleTransactionPayments\(tampilBookingIds, ringkasanMetodeBooking\)/);
  assert.match(table,/ringkasanMetodeBooking\?\.\[booking\.id\]/);
  assert.match(table,/paymentInfo\?\.label \?\? 'BELUM BAYAR'/);
  assert.match(table,/className="tx-payment-method"/);
  assert.match(groups,/Total Pembayaran Booking/);
  assert.match(groups,/totalPembayaranBooking\.cash/);
  assert.match(groups,/totalPembayaranBooking\.qris/);
  assert.match(groups,/totalPembayaranBooking\.transfer/);
  assert.match(groups,/totalPembayaranBooking\.total/);
  assert.match(groups,/Bukan penerimaan sesi kas atau omzet harian/);
  assert.match(groups,/Ringkasan pembayaran belum dapat diverifikasi/);
});

test('Tim & Akses and Transactions visual tokens, plus mobile scrolling',()=>{
  assert.match(bookCss,/font-family:var\(--font-sans/);
  assert.match(bookCss,/background:linear-gradient\(180deg,var\(--premium-highlight\),var\(--success-paper\)\)/);
  assert.match(bookCss,/font-size:12px/);
  assert.match(bookCss,/font-size:13px/);
  assert.match(bookCss,/min-width:1550px/);
  assert.match(bookCss,/overflow-x:auto/);
  assert.match(bookCss,/@media\(max-width:750px\)/);
  assert.match(bookCss,/@media\(prefers-reduced-motion:reduce\)/);
  assert.match(bookCss,/\.bk-table-page \.bk-table \.tx-trx-link:is\(:hover,:focus-visible\)/);
  assert.match(txCss,/\.tx-payments-summary-grid/);
});

test('Booking listing strictly excludes CHECK-IN, SELESAI and DIBATALKAN without touching records',()=>{
  assert.match(booking,/const bookingTerfilter = transactions\.rows\.filter\(\(b\) => b\.status === 'booking' && cocokJadwal\(b\) && cocokFilter\(b\)\)/);
  assert.match(table,/const sorted = isi\.filter\(\(booking\) => booking\.status === 'booking'\)\.sort\(/);
  assert.match(groups,/const tampilBookingIds = \[\.\.\.akanDatang, \.\.\.perluTindakan\]\.map\(\(booking\) => booking\.id\)/);
  assert.doesNotMatch(groups,/const riwayat = transactions\.rows\.filter/);
  assert.doesNotMatch(groups,/baris\(riwayat\)/);
  assert.match(groups,/kind === 'late' \|\| kind === 'action' \|\| kind === 'verify'/);
  // Actions for a still-booked and overdue room remain present for Owner.
  assert.match(table,/setHistoricalBookingId\(booking\.id\)/);
  assert.match(table,/openAdminBooking\(booking\.id\)/);
  assert.match(table,/openCheckIn\(booking\.id\)/);
  assert.doesNotMatch(booking,/\.update\(|\.insert\(|\.delete\(/);
});
