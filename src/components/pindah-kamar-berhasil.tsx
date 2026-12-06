import { ArrowLeftRight, BedDouble, CheckCircle2, CircleDollarSign, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PopupBerhasil } from '@/components/check-in-berhasil';
import { rupiah } from '@/lib/data-contoh';

export type RoomTransferSuccess = {
  transactionNumber: string;
  sourceRoomNumber: string;
  destinationRoomNumber: string;
  charge: number;
  mode: 'booking' | 'check_in';
  refreshFailed?: boolean;
};

/** Same official premium success shell as Check-in Berhasil.
 * Display-only: never retries transfer RPC or records another payment. */
export function PindahKamarBerhasil({ transfer, onClose }: {
  transfer: RoomTransferSuccess;
  onClose: () => void;
}) {
  return <PopupBerhasil
    title="Pindah Kamar Berhasil!"
    subtitle={transfer.mode === 'booking'
      ? 'Booking berhasil dipindahkan ke kamar tujuan.'
      : 'Tamu telah dipindahkan ke kamar tujuan.'}
    number={transfer.transactionNumber}
    onClose={onClose}>
    <dl className="cib-details">
      <div className="cib-row"><BedDouble /><dt>Kamar Asal</dt><span>:</span><dd>{transfer.sourceRoomNumber}</dd></div>
      <div className="cib-row"><ArrowLeftRight /><dt>Kamar Tujuan</dt><span>:</span><dd>{transfer.destinationRoomNumber}</dd></div>
      <div className="cib-row"><CheckCircle2 /><dt>Status</dt><span>:</span><dd>Berhasil Dipindahkan</dd></div>
    </dl>
    <div className="cib-total">
      <CircleDollarSign />
      <span>Biaya Pemindahan</span>
      <strong>{rupiah(transfer.charge)}</strong>
    </div>
    <p className="cib-reminder">
      <ShieldCheck />
      {transfer.mode === 'booking'
        ? 'Booking dan riwayat pembayaran lama tetap tercatat.'
        : 'Kamar asal masuk alur Housekeeping untuk dibersihkan.'}
    </p>
    {transfer.refreshFailed && <p className="cib-message" role="alert">
      Pemindahan telah berhasil, tetapi daftar kamar belum termuat ulang. Muat ulang halaman untuk melihat data terbaru.
    </p>}
    <div className="cib-actions cib-actions-single">
      <Button type="button" className="cib-digital" onClick={onClose}>Selesai</Button>
    </div>
  </PopupBerhasil>;
}
