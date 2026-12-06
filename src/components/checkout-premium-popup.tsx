import { useEffect, useRef } from 'react';
import { BedDouble, CalendarDays, CheckCircle2, Clock3, FileText, LogOut, ShieldCheck, UserRound, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PopupBerhasil } from '@/components/check-in-berhasil';
import logoPopup from '@/assets/logo-popup-wordmark.png.asset.json';
import '@/components/checkout-premium-popup.css';

export type CheckoutPresentation = {
  id: string;
  number: string;
  guestName: string;
  roomNumber: string;
  startedAt: string | null;
  amount: number;
};

function waktuWib(value: string | null) {
  if (!value) return '—';
  const time = new Date(value);
  if (Number.isNaN(time.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(time) + ' WIB';
}

export function KonfirmasiCheckout({ checkout, processing, error, onClose, onConfirm }: {
  checkout: CheckoutPresentation;
  processing: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { cancelRef.current?.focus(); }, []);
  useEffect(() => {
    if (processing) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [processing, onClose]);

  return <div className="cib-overlay" onMouseDown={e => {
    if (!processing && e.target === e.currentTarget) onClose();
  }}>
    <section className="cib-popup co-popup co-confirm" role="dialog" aria-modal="true" aria-labelledby="co-title" aria-describedby="co-description">
      <Button type="button" variant="ghost" size="icon" className="cib-close" aria-label="Tutup konfirmasi Check-out" disabled={processing} onClick={onClose}><X className="size-4" /></Button>
      <div className="cib-logo">
        <img src={logoPopup.url} alt="Baturaden 25 Homestay" />
        <div className="cib-manajemen" aria-hidden="true"><span /><b>MANAGEMENT</b><span /></div>
      </div>
      <div className="co-emblem" aria-hidden="true"><LogOut /></div>
      <p className="co-eyebrow">KONFIRMASI OPERASIONAL</p>
      <h2 id="co-title">Konfirmasi Check-out</h2>
      <p id="co-description" className="cib-subtitle">Pastikan rincian tamu dan kamar sudah benar sebelum menyelesaikan transaksi.</p>
      <div className="cib-number"><FileText />{checkout.number}</div>
      <dl className="cib-details">
        <div className="cib-row"><UserRound /><dt>Nama Tamu</dt><span>:</span><dd>{checkout.guestName}</dd></div>
        <div className="cib-row"><BedDouble /><dt>Nomor Kamar</dt><span>:</span><dd>{checkout.roomNumber}</dd></div>
        <div className="cib-row"><CalendarDays /><dt>Check-in</dt><span>:</span><dd>{waktuWib(checkout.startedAt)}</dd></div>
      </dl>
      <p className="co-checkout-clarity"><CheckCircle2 />Check-out hanya menyelesaikan proses menginap. Rincian pembayaran tetap tersedia di Detail Transaksi.</p>
      <p className="co-hk-notice"><ShieldCheck />Setelah Check-out berhasil, kamar masuk ke alur Housekeeping untuk dibersihkan.</p>
      {error && <p className="co-error" role="alert">{error}</p>}
      <div className="co-actions">
        <Button ref={cancelRef} type="button" variant="outline" disabled={processing} onClick={onClose}>Batal</Button>
        <Button type="button" disabled={processing} onClick={onConfirm}>
          <LogOut className="size-4" />{processing ? 'Memproses…' : 'Konfirmasi Check-out'}
        </Button>
      </div>
    </section>
  </div>;
}

export function CheckoutBerhasil({ checkout, checkedOutAt, onClose }: {
  checkout: CheckoutPresentation;
  checkedOutAt: string;
  onClose: () => void;
}) {
  return <PopupBerhasil
    title="Check-out Berhasil!"
    subtitle="Transaksi tamu telah diselesaikan. Kamar masuk ke alur Housekeeping."
    number={checkout.number}
    onClose={onClose}
  >
    <dl className="cib-details co-success-details">
      <div className="cib-row"><UserRound /><dt>Nama Tamu</dt><span>:</span><dd>{checkout.guestName}</dd></div>
      <div className="cib-row"><BedDouble /><dt>Nomor Kamar</dt><span>:</span><dd>{checkout.roomNumber}</dd></div>
      <div className="cib-row"><CalendarDays /><dt>Check-in</dt><span>:</span><dd>{waktuWib(checkout.startedAt)}</dd></div>
      <div className="cib-row"><Clock3 /><dt>Check-out</dt><span>:</span><dd>{waktuWib(checkedOutAt)}</dd></div>
    </dl>
    <p className="co-checkout-clarity co-checkout-clarity-success"><CheckCircle2 />Transaksi menginap telah selesai. Tidak ada penagihan ulang pada proses Check-out.</p>
    <p className="co-hk-notice co-hk-success"><CheckCircle2 />Kamar telah dialihkan ke proses Housekeeping. Status READY menunggu pekerjaan kebersihan selesai.</p>
    <div className="cib-actions cib-actions-single"><Button type="button" className="cib-digital co-done" onClick={onClose}>Selesai</Button></div>
  </PopupBerhasil>;
}
