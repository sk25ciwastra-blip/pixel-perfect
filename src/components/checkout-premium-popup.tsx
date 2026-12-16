import { useEffect, useRef, useState } from 'react';
import { BedDouble, CalendarDays, CheckCircle2, Clock3, ClockAlert, FileText, LogOut, ShieldCheck, UserRound, RefreshCcw, CalendarPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PopupBerhasil } from '@/components/check-in-berhasil';
import { checkoutTimeWindow } from '@/lib/checkout-time-policy';
import logoPopup from '@/assets/logo-popup-wordmark.png.asset.json';
import '@/components/checkout-premium-popup.css';

export type CheckoutPresentation = {
  id: string;
  number: string;
  guestName: string;
  roomNumber: string;
  startedAt: string | null;
  amount: number;
  endsAt: string | null;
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

export function KonfirmasiCheckout({ checkout, processing, error, onClose, onConfirm, onOvertime, onExtend, nowMs, overtimeResolved = false, onOwnerConfirm, ownerPinConfigured }: {
  checkout: CheckoutPresentation;
  processing: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
  onOvertime: () => void;
  onExtend: () => void;
  nowMs: number;
  overtimeResolved?: boolean;
  onOwnerConfirm?: ((pin: string, reason: string) => Promise<void>) | undefined;
  ownerPinConfigured?: boolean;
}) {
  const timeState = checkoutTimeWindow(checkout.endsAt, nowMs);
  const needsAction = timeState.overdue && !overtimeResolved;
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [reason, setReason] = useState('');
  const ownerVisible = needsAction && Boolean(onOwnerConfirm);
  function closeOwner() { setOwnerOpen(false); setPin(''); setReason(''); }
  useEffect(() => { if (!ownerVisible) { setOwnerOpen(false); setPin(''); setReason(''); } }, [ownerVisible]);
  useEffect(() => { cancelRef.current?.focus(); }, []);
  useEffect(() => {
    if (processing) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') { if (ownerOpen) closeOwner(); else onClose(); }
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [processing, onClose, ownerOpen]);

  return <div className="cib-overlay">
    <section className="cib-popup co-popup co-confirm" role="dialog" aria-modal="true" aria-labelledby="co-title" aria-describedby="co-description">
      
      <div className="cib-logo">
        <img src={logoPopup.url} alt="Baturaden 25 Homestay" />
        <div className="cib-manajemen" aria-hidden="true"><span /><b>MANAGEMENT</b><span /></div>
      </div>
      <div className="co-emblem" aria-hidden="true"><LogOut /></div>
      <p className="co-eyebrow">KONFIRMASI OPERASIONAL</p>
      <h2 id="co-title">Konfirmasi Check-out</h2>
      <p id="co-description" className="cib-subtitle">{needsAction ? 'Masa toleransi telah berakhir. Selesaikan salah satu tindakan berikut sebelum Check-out.' : 'Pastikan tamu sudah meninggalkan kamar sebelum menyelesaikan Check-out.'}</p>
      <div className="cib-number"><FileText />{checkout.number}</div>
      <dl className="cib-details">
        <div className="cib-row"><UserRound /><dt>Nama Tamu</dt><span>:</span><dd>{checkout.guestName}</dd></div>
        <div className="cib-row"><BedDouble /><dt>Nomor Kamar</dt><span>:</span><dd>{checkout.roomNumber}</dd></div>
        <div className="cib-row"><CalendarDays /><dt>Check-in</dt><span>:</span><dd>{waktuWib(checkout.startedAt)}</dd></div>
        <div className="cib-row"><Clock3 /><dt>Batas Check-out</dt><span>:</span><dd>{waktuWib(checkout.endsAt)}</dd></div>
      </dl>
      {needsAction ? (
        <div className="co-time-overdue" role="alert">
          <div className="co-time-overdue-title"><ClockAlert className="size-5"/>Toleransi 15 menit terlewati</div>
          <p>Lewat toleransi {timeState.overtimeMinutes} menit. Check-out biasa tidak tersedia sebelum Overtime atau Extend diproses.</p>
          <p className="co-time-overdue-helper">Pilih satu tindakan. Biaya dan pembayaran akan ditampilkan terpisah, bukan mengulang tagihan kamar.</p>
        </div>
      ) : (
        <p className="co-hk-notice"><ShieldCheck />{timeState.inGrace
          ? 'Masih dalam toleransi 15 menit. Check-out dapat diselesaikan tanpa biaya Overtime.'
          : overtimeResolved
            ? 'Overtime sudah ditangani. Selesaikan Check-out sebelum batas waktu yang telah dibayar.'
            : 'Setelah Check-out berhasil, kamar masuk ke alur Housekeeping untuk dibersihkan.'}</p>
      )}
      {!needsAction && <p className="co-checkout-clarity"><CheckCircle2 />
        Rincian pembayaran tetap tersedia di Detail Transaksi.
      </p>}
      {error && <p className="co-error" role="alert">{error}</p>}
      {needsAction && ownerVisible && ownerOpen ? (
        <form className="co-owner-pin-form" onSubmit={async (event) => {
          event.preventDefault();
          if (processing || !ownerPinConfigured || !onOwnerConfirm || !/^\d{6}$/.test(pin) || reason.trim().length < 5) return;
          const enteredPin = pin; setPin('');
          await onOwnerConfirm(enteredPin, reason.trim());
        }}>
          <div className="co-owner-heading"><ShieldCheck size={20}/> Konfirmasi PIN Owner</div>
          <p>Check-out tanpa tagihan overtime tambahan. Pelunasan sebelumnya tetap wajib dan keputusan dicatat.</p>
          {!ownerPinConfigured ? <p role="status">PIN belum dibuat. Buka Pengaturan → Keamanan → PIN Owner.</p> : <>
            <label>PIN Owner<input autoFocus type="password" inputMode="numeric" autoComplete="off" maxLength={6} pattern="[0-9]{6}" required disabled={processing} value={pin} onChange={e => setPin(e.target.value.replace(/[^0-9]/g, '').slice(0,6))}/></label>
            <label>Alasan keputusan<textarea required minLength={5} maxLength={200} disabled={processing} value={reason} onChange={e => setReason(e.target.value)} placeholder="Contoh: dispensasi Owner"/></label>
          </>}
          <div className="co-actions">
            <Button type="button" variant="outline" disabled={processing} onClick={closeOwner}>Batal</Button>
            <Button type="submit" disabled={processing || !ownerPinConfigured || pin.length !== 6 || reason.trim().length < 5}>{processing ? 'Memproses…' : 'Konfirmasi Check-out'}</Button>
          </div>
        </form>
      ) : needsAction ? (
        <div className="co-time-choices" aria-label="Pilihan penanganan keterlambatan">
          <Button type="button" disabled={processing} onClick={onOvertime}>
            <RefreshCcw className="size-5"/> Overtime
          </Button>
          <Button type="button" disabled={processing} onClick={onExtend}>
            <CalendarPlus className="size-5"/> Extend
          </Button>
          {ownerVisible && <Button className="co-owner-access" type="button" disabled={processing} onClick={() => setOwnerOpen(true)}>
            <ShieldCheck className="size-5"/> Hak Akses Owner
          </Button>}
        </div>
      ) : (
        <div className="co-actions">
          <Button ref={cancelRef} type="button" variant="outline" disabled={processing} onClick={onClose}>Batal</Button>
          <Button type="button" disabled={processing} onClick={onConfirm}>
            <LogOut className="size-4" />{processing ? 'Memproses…' : 'Konfirmasi Check-out'}
          </Button>
        </div>
      )}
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
    <p className="co-checkout-clarity co-checkout-clarity-success"><CheckCircle2 />Tidak ada penagihan ulang pada proses Check-out.</p>
    <p className="co-hk-notice co-hk-success"><CheckCircle2 />Kamar telah dialihkan ke proses Housekeeping. Status READY menunggu pekerjaan kebersihan selesai.</p>
    <div className="cib-actions cib-actions-single"><Button type="button" className="cib-digital co-done" onClick={onClose}>Selesai</Button></div>
  </PopupBerhasil>;
}
