import { checkoutTimeWindow } from './checkout-time-policy';
import { yearEndOvertimeHourlyRate } from './year-end-pricing';
import { manualReminderEligibility, reminderTimeWib, type ReminderCandidate } from './whatsapp-manual-reminders';
import { renderWhatsAppTemplate } from './whatsapp-template-core';

const footer = '_Pesan ini dibuat secara otomatis oleh sistem Baturaden 25 Management._';
export const SMART_BOOKING = [
  '*BATURADEN 25 HOMESTAY*', '*— KONFIRMASI BOOKING —*', '',
  '_Halo Kak [NAMA_TAMU] 👋_',
  '_Terima kasih telah melakukan Booking di Baturaden 25 Homestay. Pemesanan kamar Kakak telah berhasil dikonfirmasi._', '',
  '*RINCIAN BOOKING*',
  'ID Transaksi : [NOMOR_TRANSAKSI]', 'Nama Tamu : [NAMA_TAMU]', 'Tipe Kamar : [TIPE_KAMAR]',
  'No. Kamar : [NOMOR_KAMAR]', 'Paket : [PAKET]', 'Jumlah Tamu : [JUMLAH_TAMU]',
  'Check-in : [CHECKIN_WIB]', 'Check-out : [CHECKOUT_WIB]', '',
  '*INFORMASI PEMBAYARAN*', 'Total Tagihan : [TOTAL_TAGIHAN]',
  'Telah Dibayar : [TOTAL_DIBAYAR_BERSIH]', 'Sisa Pembayaran : [SISA_TAGIHAN]',
  'Status : *[STATUS_PEMBAYARAN]*', '',
  '_Bukti Booking dapat dilihat pada PDF yang dikirim oleh Admin._',
  '_Kami menantikan kedatangan Kakak. Sampai jumpa di Baturaden 25 Homestay!_ 😊', '',
  '*Salam hangat,*', '*Baturaden 25 Homestay*', '', footer,
].join('\n');
export const SMART_GRACE = [
  '*BATURADEN 25 HOMESTAY*', '*— PENGINGAT CHECK-OUT —*', '',
  '_Halo Kak [NAMA_TAMU] 👋_',
  '_Kami ingin menginformasikan bahwa waktu menginap Kakak telah berakhir dan saat ini telah memasuki masa toleransi check-out._', '',
  'No. kamar : [NOMOR_KAMAR]', 'Waktu check-out : [BATAS_CHECKOUT_WIB]', 'Batas toleransi : [BATAS_TOLERANSI_WIB]', '',
  '_Apabila melebihi batas toleransi 15 menit, akan dikenakan biaya overtime sebesar_ *Rp50.000/jam.*',
  '_Jika Kakak ingin memperpanjang waktu menginap, silakan hubungi Admin kami ya, Kak._ 😊', '',
  '_Terima kasih atas perhatian dan kerja samanya._', '*Baturaden 25 Homestay*', '', footer,
].join('\n');
export const SMART_OVERTIME = [
  '*BATURADEN 25 HOMESTAY*', '*— PEMBERITAHUAN OVERTIME —*', '',
  '_Halo Kak [NAMA_TAMU] 👋_',
  '_Kami ingin menginformasikan bahwa waktu menginap Kakak telah melewati batas toleransi check-out selama 15 menit._', '',
  'No. kamar : [NOMOR_KAMAR]', 'Waktu check-out : [BATAS_CHECKOUT_WIB]',
  'Durasi keterlambatan : [DURASI_OVERTIME]',
  '*Estimasi biaya overtime saat ini : [BIAYA_OVERTIME]*', '',
  '_Sesuai ketentuan penginapan, biaya overtime dikenakan sebesar Rp50.000/jam._',
  '_Mohon segera menghubungi Admin kami untuk konfirmasi check-out atau perpanjangan waktu menginap ya, Kak._',
  '_Terima kasih atas pengertian dan kerja samanya._ 🙏', '', '*Baturaden 25 Homestay*', '', footer,
].join('\n');
export const SMART_THANK_YOU = [
  '*BATURADEN 25 HOMESTAY*', '*— THANK YOU FOR STAYING —*', '',
  '_Halo Kak [NAMA_TAMU] 👋_',
  '_Terima kasih telah memilih Baturaden 25 Homestay sebagai tempat beristirahat. Semoga kunjungan Kakak memberikan pengalaman yang menyenangkan._', '',
  '_Kritik & saran Kakak sangat berarti bagi kami._', '📩 hello@baturaden25.com', '',
  '_Hati-hati di perjalanan dan sampai jumpa kembali!_ 🤍', '', '*Salam hangat,*', '*Baturaden 25 Homestay*', '', footer,
].join('\n');

export function roomContactKind(t: ReminderCandidate, now: number) {
  if (t.status !== 'check_in' || t.checked_out_at) return null;
  const kind = manualReminderEligibility(t, now);
  // The AVS goes red exactly at 15 min, but official charge policy is strictly >15 min.
  // Do not tell a guest that the grace deadline has been exceeded before it actually has.
  if (kind === 'PEMBERITAHUAN_OVERTIME' && !checkoutTimeWindow(t.ends_at, now).overdue) return 'PENGINGAT_WAKTU_HABIS';
  return kind === 'PENGINGAT_WAKTU_HABIS' || kind === 'PEMBERITAHUAN_OVERTIME' ? kind : null;
}
export function renderRoomContact(t: ReminderCandidate, name: string, room: string, body: string, now: number) {
  const kind = roomContactKind(t, now);
  if (!kind) throw Error('Kondisi kamar telah berubah.');
  const window = checkoutTimeWindow(t.ends_at, now);
  if (!window.known || !window.graceEnd) throw Error('Batas waktu belum terverifikasi.');
  const hourlyRate = yearEndOvertimeHourlyRate(t.ends_at);
  // Keep the Owner's saved template/version unchanged. Replace only its explicit
  // per-hour tariff in the outgoing draft (never unrelated room/guest charges).
  const effectiveBody = body.replace(/Rp\s*50[.,]000(?=\s*(?:\/\s*jam|per\s+jam)\b)/gi,
    'Rp'+hourlyRate.toLocaleString('id-ID'));
  const draft = hourlyRate === 70_000 && !/Rp\s*70[.,]000/i.test(effectiveBody)
    ? effectiveBody+'\n\n_Tarif overtime edisi khusus: Rp70.000/jam._'
    : effectiveBody;
  return renderWhatsAppTemplate(kind, draft, {
    NAMA_TAMU: name, NOMOR_TRANSAKSI: t.transaction_number, NOMOR_KAMAR: room,
    BATAS_CHECKOUT_WIB: reminderTimeWib(t.ends_at), BATAS_TOLERANSI_WIB: reminderTimeWib(window.graceEnd),
    DURASI_OVERTIME: window.overdue ? Math.ceil((now-Date.parse(t.ends_at!))/60000)+' menit' : null,
    BIAYA_OVERTIME: window.overdue ? new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(window.startedHours*hourlyRate) : null,
  });
}
