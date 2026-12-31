import { useId, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BedDouble, Box, CalendarDays, FileText, MessageCircle, Layers, Printer, ShieldCheck, UserRoundPlus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ReceiptTransactionButton } from '@/components/receipt-actions';
import { supabase } from '@/integrations/supabase/client';
import { isWindowsWhatsApp } from '@/lib/whatsapp';
import { usePaymentConfirmation } from '@/lib/use-payment-confirmation';
import { featureFlags } from '@/lib/feature-flags';
import { TambahTamuAction } from '@/components/tambah-tamu-action';
import { rupiah } from '@/lib/data-contoh';
import { checkInResultLabels } from '@/lib/checkin-result-labels';
import { PopupResultHeader } from '@/components/popup-result-layout';
import '@/components/check-in-berhasil.css';

export function PopupBerhasil({ title, subtitle, number, children, onClose }: {
  title: string; subtitle: string; number: string; children: ReactNode; onClose: () => void;
}) {
  const titleId = useId();
  return <div className="cib-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="cib-popup" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      
      <PopupResultHeader title={title} subtitle={subtitle} number={number} titleId={titleId}/>
      {children}
    </section>
  </div>;
}

export function CheckInBerhasil({ transactionNumber, onClose, mode = 'check_in' }: {
  transactionNumber: string; onClose: () => void; mode?: 'check_in' | 'booking';
}) {
  const hook = usePaymentConfirmation();
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [printPrepared, setPrintPrepared] = useState(false);
  const [waOpened, setWaOpened] = useState(false);
  const dispatching = useRef(false);
  const [downloaded, setDownloaded] = useState(false);
  const [draft, setDraft] = useState('');
  const result = useQuery({
    queryKey: ['check-in-result', transactionNumber],
    queryFn: async () => {
      const { data, error } = await supabase.from('transactions')
        .select('id,transaction_number,status,started_at,ends_at,scheduled_check_in,scheduled_check_out,guest_count,extra_guest_count,price_snapshot,rooms(room_number,room_types(name)),packages(name)')
        .eq('transaction_number', transactionNumber).single();
      if (error) throw error;
      return data;
    },
  });
  const t = result.data;
  const labels = checkInResultLabels(t, result.isPending);
  const booking = mode === 'booking';
  const payments = useQuery({
    queryKey: ['check-in-result-payments', t?.id],
    enabled: booking && !!t,
    queryFn: async () => {
      const { data, error } = await supabase.from('payments').select('amount,kind').eq('transaction_id', t!.id);
      if (error) throw error;
      return data;
    },
  });
  const bookingPaid = (payments.data ?? []).reduce((sum, p) => sum + Number(p.amount), 0);
  const bookingLunas = !!t && !!payments.data && bookingPaid >= Number(t.price_snapshot ?? 0);
  const timestamp = booking ? t?.scheduled_check_in : t?.started_at;
  const date = timestamp ? new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(timestamp)) : '—';
  const time = timestamp ? new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(timestamp)) + ' WIB' : '';
  const download = async () => {
    if (!t || busy) return;
    setBusy('pdf'); setMessage(''); setDownloaded(false); setDraft('');
    try {
      await hook.download(t.id);
      setDownloaded(true);
      setMessage('PDF berhasil diunduh. Lampirkan berkas secara manual melalui WhatsApp.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Bukti pembayaran belum dapat diunduh.'); }
    finally { setBusy(''); }
  };
  async function openDigitalChat() {
    if (!t || !downloaded || busy || dispatching.current) return false;
    dispatching.current = true;
    setBusy('wa'); setMessage(''); setDraft('');
    try {
      const result = await hook.openDigitalWhatsApp(t.id, booking && isWindowsWhatsApp());
      setWaOpened(true);
      setDraft(result.message);
      setMessage('Tujuan WhatsApp disiapkan. Periksa nomor pada chat; lampirkan bukti secara manual.');
      return true;
    } catch (error) { setMessage(error instanceof Error ? error.message : 'WhatsApp gagal dibuka.'); return false; }
    finally { dispatching.current = false; setBusy(''); }
  }
  async function finishBooking() {
    if (busy || dispatching.current) return;
    if (!booking || waOpened) { onClose(); return; }
    if (!downloaded || !printPrepared) { setMessage('Selesaikan permintaan Cetak Struk dan Unduh PDF sebelum membuka WhatsApp.'); return; }
    if (await openDigitalChat()) onClose();
  }
  const rows = [
    { icon: BedDouble, label: 'Kamar / Tipe', value: labels.room },
    { icon: Box, label: 'Paket', value: labels.packageName },
    { icon: CalendarDays, label: booking ? 'Jadwal Check-in' : 'Check-in', value: `${date}${time ? ` · ${time}` : ''}` },
    { icon: CalendarDays, label: booking ? 'Jadwal Check-out' : 'Batas Check-out', value: (booking ? t?.scheduled_check_out : t?.ends_at) ? new Intl.DateTimeFormat('id-ID', {timeZone:'Asia/Jakarta',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date((booking ? t?.scheduled_check_out : t?.ends_at)!))+' WIB' : 'Memuat…' },
    { icon: Users, label: 'Jumlah Tamu', value: t ? `${t.guest_count} Orang` : '—' },
    { icon: UserRoundPlus, label: 'Tamu Tambahan', value: t ? `${t.extra_guest_count} Orang` : '—' },
  ];
  return <PopupBerhasil title={booking ? 'Booking Berhasil!' : 'Check-in Berhasil!'} subtitle={booking ? 'Reservasi berhasil disimpan.' : 'Transaksi berhasil disimpan.'} number={transactionNumber} onClose={onClose}>
      <dl className="cib-details">{rows.map(({ icon: Icon, label, value }) => <div className="cib-row" key={label}><Icon /><dt>{label}</dt><span>:</span><dd>{value}</dd></div>)}</dl>
      {(result.isError || labels.incomplete) && <p className="cib-message" role="alert">{booking ? 'Booking' : 'Check-in'} sudah berhasil; sebagian rincian belum dapat dimuat. <Button type="button" variant="link" disabled={result.isFetching} onClick={() => void result.refetch()}>Muat ulang rincian</Button></p>}
      <div className="cib-total"><Layers /><span>{booking && !bookingLunas ? 'Pembayaran Diterima' : 'Total Pembayaran'}</span><strong>{booking ? (payments.data ? rupiah(bookingPaid) : '—') : (t ? rupiah(Number(t.price_snapshot)) : '—')}</strong></div>
      {t && <div className="cib-secondary-action">
        <TambahTamuAction transactionId={t.id} transactionNumber={t.transaction_number}
          guestCount={t.guest_count} status={t.status}
          className="cib-secondary"
          onSuccess={async () => {
            await Promise.allSettled([result.refetch(), payments.refetch()]);
          }}
        />
      </div>}
      <div className="cib-proof-grid">
        {featureFlags.receipt58mm ? <ReceiptTransactionButton transactionNumber={transactionNumber} label="Cetak Struk 58 mm" onPrepared={() => setPrintPrepared(true)} /> : <Button type="button" variant="outline" className="cib-print" disabled title="Cetak struk 58 mm belum diaktifkan"><Printer />Cetak Struk 58 mm</Button>}
        <Button type="button" className="cib-digital" disabled={!t || !hook.pdfAvailable || !!busy} onClick={() => void download()}><FileText />{busy === 'pdf' ? 'Menyiapkan…' : 'Unduh PDF A5'}</Button>
      </div>
      {!hook.pdfAvailable && <p className="cib-status">Bukti PDF tidak tersedia untuk akses atau sesi saat ini.</p>}
      {(!booking || !printPrepared || waOpened) && <Button type="button" variant="outline" className="cib-secondary cib-wide" disabled={!!busy || !downloaded || !hook.pdfAvailable} onClick={() => void openDigitalChat()}><MessageCircle />{busy === 'wa' ? 'Memverifikasi…' : 'Buka WhatsApp'}</Button>}
      {message && <p role="status" className="cib-message cib-status">{message}</p>}
      {draft && <textarea aria-label="Draf WhatsApp" readOnly value={draft} rows={5} className="cib-draft"/>}
      <p className="cib-reminder"><ShieldCheck />Pastikan tamu menerima bukti pembayaran. Untuk WhatsApp, lampirkan PDF dan kirim secara manual.</p>
      <div className="cib-result-footer">
        <Button type="button" className="cib-digital" disabled={!!busy || (booking && !waOpened && (!downloaded || !printPrepared))} onClick={booking ? () => void finishBooking() : onClose}>{booking && !waOpened ? 'Selesai & Buka WhatsApp' : 'Selesai'}</Button>
        {booking && !waOpened && <Button type="button" variant="outline" className="cib-secondary" disabled={!!busy} onClick={onClose}>Selesai tanpa WhatsApp</Button>}
      </div>
      {booking && !waOpened && (!downloaded || !printPrepared) && <p className="cib-message">Siapkan cetak struk dan unduh PDF untuk mengaktifkan Selesai & Buka WhatsApp.</p>}
  </PopupBerhasil>;
}
