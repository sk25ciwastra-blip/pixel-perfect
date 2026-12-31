import type { PaymentConfirmation } from './payment-confirmation';
import { whatsAppReservationRecipient } from './whatsapp';
import type { ConfirmationWhatsAppWindow } from './payment-confirmation-whatsapp';

export type CheckInIdentity = { transactionId: string; transactionNumber: string };
export type RefreshedCheckIn = { id: string; transaction_number: string; started_at: string | null;
  ends_at: string | null; scheduled_check_out: string | null; status: string };
export type ConfirmationState = {
  identity: CheckInIdentity | null;
  status: 'closed' | 'loading' | 'ready' | 'error';
  checkIn: RefreshedCheckIn | null;
  error: string;
};
export const CLOSED_CONFIRMATION: ConfirmationState = { identity: null, status: 'closed', checkIn: null, error: '' };
export type ConfirmationDocument = PaymentConfirmation & {
  ledgerRevision: string;
  sourceGuestId?: string;
  sourcePaymentDigest?: string;
  sourceChargeContext?: string;
};
export type ConfirmationDependencies = {
  refreshCheckIn: (id: string, number: string) => Promise<RefreshedCheckIn>;
  load: (id: string) => Promise<ConfirmationDocument>;
  /** Optional fast final check. When absent, retain the old full-reload guard. */
  revalidate?: (data: ConfirmationDocument) => Promise<void>;
  download: (data: ConfirmationDocument, forceSummary?: boolean) => Promise<() => void>;
  downloadPayment?: (data: ConfirmationDocument, paymentId: string | string[]) => Promise<() => void>;
  /** Legacy isolated-test adapter only; the production hook no longer wires JPG. */
  downloadJpg?: (data: ConfirmationDocument) => Promise<() => void>;
  reserveWhatsApp: () => ConfirmationWhatsAppWindow;
  openPreparedWhatsApp?: (phone: string, message: string) => void;
  bookingMessage?: (data: ConfirmationDocument) => Promise<string>;
  print: (number: string) => Promise<void>;
  thermalEnabled: () => boolean;
  changed: (state: ConfirmationState) => void;
};

/** No check-in/payment/receipt creation on success capture, close, PDF or WhatsApp. */
export function createPaymentConfirmationActions(deps: ConfirmationDependencies) {
  let generation = 0;
  let downloaded: { id: string; phone: string | null; ledgerRevision: string } | null = null;
  let digital: { document: ConfirmationDocument; format: 'pdf' | 'jpg' } | null = null;
  let busy = false;
  let pendingWhatsApp: ConfirmationWhatsAppWindow | null = null;
  function cancelWhatsApp() {
    pendingWhatsApp?.close();
    pendingWhatsApp = null;
  }
  function clear() {
    generation++;
    downloaded = null;
    digital = null;
    cancelWhatsApp();
    deps.changed(CLOSED_CONFIRMATION);
  }
  async function captureCheckInSuccess(identity: CheckInIdentity) {
    const current = ++generation;
    downloaded = null;
    digital = null;
    cancelWhatsApp();
    deps.changed({ identity, status: 'loading', checkIn: null, error: '' });
    try {
      const checkIn = await deps.refreshCheckIn(identity.transactionId, identity.transactionNumber);
      if (checkIn.id !== identity.transactionId || checkIn.transaction_number !== identity.transactionNumber || checkIn.status !== 'check_in') {
        throw new Error('Hasil refresh Check-in tidak cocok; jangan ulang Check-in.');
      }
      if (generation === current) deps.changed({ identity, status: 'ready', checkIn, error: '' });
    } catch (error) {
      if (generation === current) deps.changed({ identity, status: 'error', checkIn: null,
        error: error instanceof Error ? error.message : 'Check-in berhasil; hasil refresh belum tersedia. Jangan ulang Check-in.' });
    }
  }
  async function download(transactionId: string, forceSummary = false) {
    if (busy) throw new Error('Dokumen sedang disiapkan.');
    const current = generation;
    busy = true;
    downloaded = null;
    digital = null;
    try {
      const data = await deps.load(transactionId);
      if (data.transactionId !== transactionId) throw new Error('Dokumen transaksi tidak cocok.');
      if (generation !== current) throw new Error('Permintaan dokumen sudah ditutup.');
      const save = await deps.download(data, forceSummary);
      if (generation !== current) throw new Error('Permintaan dokumen sudah ditutup.');
      if (deps.revalidate) {
        await deps.revalidate(data); // Same access/ledger checks; no duplicate full PDF data projection.
        if (generation !== current) throw new Error('Permintaan dokumen sudah ditutup.');
      } else {
        const latest = await deps.load(transactionId);
        if (generation !== current || latest.transactionId !== transactionId || latest.ledgerRevision !== data.ledgerRevision ||
          latest.guest.phone !== data.guest.phone) throw new Error('Data atau sesi berubah; unduh PDF kembali.');
      }
      save();
      if (generation === current) {
        downloaded = { id: transactionId, phone: data.guest.phone, ledgerRevision: data.ledgerRevision };
        digital = { document: data, format: 'pdf' };
      }
      return data;
    } finally { busy = false; }
  }
  async function downloadPayment(transactionId: string,paymentId:string|string[]) {
    if(!deps.downloadPayment)throw Error('Bukti riwayat belum tersedia.');
    if(busy)throw Error('Dokumen sedang disiapkan.');
    const current=generation;busy=true;
    try{
      const data=await deps.load(transactionId);
      const ids=typeof paymentId==='string'?[paymentId]:paymentId;
      if(generation!==current || data.transactionId!==transactionId || ids.length<1||ids.length>2||
        new Set(ids).size!==ids.length||ids.some(id=>data.history.filter(p=>p.id===id&&p.type==='payment').length!==1))
        throw Error('Referensi pembayaran tidak cocok atau permintaan ditutup.');
      const save=await deps.downloadPayment(data,paymentId);
      if(generation!==current)throw Error('Permintaan dokumen sudah ditutup.');
      if(deps.revalidate)await deps.revalidate(data);
      else{
        const latest=await deps.load(transactionId);
        if(latest.transactionId!==transactionId || latest.ledgerRevision!==data.ledgerRevision ||
          latest.sourceChargeContext!==data.sourceChargeContext)throw Error('Data atau sesi berubah.');
      }
      if(generation!==current)throw Error('Permintaan dokumen sudah ditutup.');
      save();
    }finally{busy=false;}
  }
  async function downloadJpg(transactionId: string) {
    if (!deps.downloadJpg) throw new Error('Format JPG tidak tersedia. Gunakan PDF.');
    if (busy) throw new Error('Dokumen sedang disiapkan.');
    const current = generation;
    busy = true;
    digital = null;
    try {
      const data = await deps.load(transactionId);
      if (data.transactionId !== transactionId) throw new Error('Dokumen transaksi tidak cocok.');
      if (generation !== current) throw new Error('Permintaan dokumen sudah ditutup.');
      const save = await deps.downloadJpg(data);
      if (generation !== current) throw new Error('Permintaan dokumen sudah ditutup.');
      if (deps.revalidate) {
        await deps.revalidate(data);
        if (generation !== current) throw new Error('Permintaan dokumen sudah ditutup.');
      } else {
        const latest = await deps.load(transactionId);
        if (generation !== current || latest.transactionId !== transactionId || latest.ledgerRevision !== data.ledgerRevision ||
          latest.guest.phone !== data.guest.phone) throw new Error('Data atau sesi berubah; unduh JPG kembali.');
      }
      save();
      if (generation === current) digital = { document: data, format: 'jpg' };
      return data;
    } finally { busy = false; }
  }
  async function openWhatsApp(transactionId: string) {
    if (downloaded?.id !== transactionId) throw new Error('Unduh PDF dahulu, lalu lampirkan manual di WhatsApp.');
    if (busy) throw new Error('Dokumen sedang disiapkan.');
    const current = generation;
    busy = true;
    let popup: ConfirmationWhatsAppWindow | null = null;
    try {
      popup = deps.reserveWhatsApp(); // Still in the original click, before any await; no PII.
      pendingWhatsApp = popup;
      const data = await deps.load(transactionId); // Fresh auth/permission check remains mandatory.
      if (generation !== current || downloaded?.id !== transactionId || data.transactionId !== transactionId ||
        data.guest.phone !== downloaded.phone || data.ledgerRevision !== downloaded.ledgerRevision) {
        throw new Error('Data atau sesi berubah; unduh PDF kembali.');
      }
      const phone = whatsAppReservationRecipient(data.guest.phone ?? '');
      if (!phone) throw new Error('Nomor WhatsApp tamu belum valid atau akses tidak tersedia.');
      popup.navigate(phone); // Chat only, after validation. Attachment remains manual.
    } catch (error) {
      popup?.close();
      throw error;
    } finally {
      if (pendingWhatsApp === popup) pendingWhatsApp = null;
      busy = false;
    }
  }
  /** Explicit PDF/JPG workflow. The legacy PDF-only action remains intact. */
  async function openDigitalWhatsApp(transactionId: string, preferPwa = false) {
    const saved = digital;
    if (!saved || saved.document.transactionId !== transactionId) throw new Error(deps.downloadJpg ? 'Unduh PDF atau JPG transaksi ini dahulu.' : 'Unduh PDF transaksi ini dahulu.');
    if (busy) throw new Error('Dokumen sedang disiapkan.');
    const current = generation;
    busy = true;
    let popup: ConfirmationWhatsAppWindow | null = null;
    // Compare the actual rendered content, excluding only generatedAt.
    const fingerprint = (data: ConfirmationDocument) => {
      const { generatedAt: _generatedAt, ...stable } = data;
      return JSON.stringify(stable);
    };
    try {
      const usePrepared = preferPwa && Boolean(deps.openPreparedWhatsApp);
      if (!usePrepared) { popup = deps.reserveWhatsApp(); pendingWhatsApp = popup; }
      const data = await deps.load(transactionId);
      if (generation !== current || digital !== saved || fingerprint(data) !== fingerprint(saved.document)) {
        throw new Error('Data atau sesi berubah; unduh bukti digital kembali.');
      }
      if (data.transactionStatus === 'cancelled') throw new Error('Transaksi dibatalkan; periksa bukti di Detail Transaksi.');
      const phone = whatsAppReservationRecipient(data.guest.phone ?? '');
      if (!phone) throw new Error('Nomor WhatsApp tamu belum valid.');
      const booking = data.transactionStatus === 'booking';
      let message: string;
      if (booking) {
        if (!deps.bookingMessage) throw new Error('Template resmi Booking belum tersedia.');
        message = await deps.bookingMessage(data);
      } else {
        message = [
          `Halo Kak ${data.guest.name}, kami dari Baturaden 25 Homestay.`,
          `Berikut bukti pembayaran untuk transaksi ${data.transactionNumber}.`,
          'Terima kasih.'
        ].join('\n');
      }
      const latest = await deps.load(transactionId);
      if (generation !== current || digital !== saved || fingerprint(latest) !== fingerprint(data)) {
        throw new Error('Data atau sesi berubah; unduh bukti digital kembali.');
      }
      // All routes preserve the validated draft; the caller retains a copyable
      // draft if WhatsApp does not prefill. Sending and attachments remain manual.
      if (usePrepared) {
        if (!booking) throw Error('Jalur otomatis hanya untuk Booking.');
        deps.openPreparedWhatsApp!(phone,message);
      } else popup!.navigate(phone, message);
      return { message, format: saved.format };
    } catch (error) {
      popup?.close();
      throw error;
    } finally {
      if (pendingWhatsApp === popup) pendingWhatsApp = null;
      busy = false;
    }
  }
  async function print(transactionNumber: string) {
    if (!deps.thermalEnabled()) throw new Error('Cetak struk 58mm belum diaktifkan.');
    return deps.print(transactionNumber);
  }
  return { captureCheckInSuccess, download, downloadPayment, downloadJpg, openWhatsApp, openDigitalWhatsApp, print, clear };
}
