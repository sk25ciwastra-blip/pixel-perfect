import { ArrowLeftRight, BedDouble, CheckCircle2, CircleDollarSign, ShieldCheck, FileText, Printer } from 'lucide-react';
import { useEffect,useRef,useState } from 'react';
import { SupplementalProofWhatsApp } from './supplemental-proof-whatsapp';
import type { ConfirmationDocument } from '@/lib/payment-confirmation-actions';
import { usePaymentConfirmation } from '@/lib/use-payment-confirmation';
import { issueExtraGuestReceipts } from '@/lib/extra-guest-receipt';
import { loadPaymentConfirmation,revalidatePaymentConfirmation } from '@/lib/payment-confirmation-data';
import { selectSupplementalPayments,type SupplementalProof } from '@/lib/supplemental-payment-proof';
import { supabase } from '@/integrations/supabase/client';
import { openReceiptPrintWindow,printReceiptBatch } from '@/lib/receipt-print';
import { pos58GdiRoute,selectPos58Inbox,openPos58OfficialPreview,openPos58OfficialPrint } from '@/lib/pos58-official-download';
import '@/components/stay-time-proof-actions.css';
import { Button } from '@/components/ui/button';
import { PopupBerhasil } from '@/components/check-in-berhasil';
import { rupiah } from '@/lib/data-contoh';

export type RoomTransferSuccess = {
  transactionId: string;
  transactionNumber: string;
  roomTransferId: string;
  paymentIds: string[];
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
  const access=usePaymentConfirmation();
  const [busy,setBusy]=useState(''),[message,setMessage]=useState(''),[saved,setSaved]=useState<ConfirmationDocument|null>(null);
  const [issued,setIssued]=useState(false);
  const keys=useRef(new Map<string,string>());
  const inFlight=useRef(false);
  const active=useRef(false);active.current=access.pdfAvailable;
  const proof:SupplementalProof={transactionId:transfer.transactionId,transactionNumber:transfer.transactionNumber,kind:'room_transfer',chargeTotal:transfer.charge,paymentIds:transfer.paymentIds};
  const valid=transfer.charge>0&&transfer.paymentIds.length>0&&Boolean(transfer.roomTransferId);
  // Financial RPC has already committed. Receipt issuance is idempotent; never retry the move.
  async function issue() {
    if(!valid||!active.current||inFlight.current)return;
    inFlight.current=true;setBusy('issue');setMessage('');
    try{
      const doc=await loadPaymentConfirmation(proof.transactionId,supabase);
      selectSupplementalPayments(doc,proof);
      await revalidatePaymentConfirmation(doc,supabase);
      if(!active.current)throw Error('Akses berubah.');
      await issueExtraGuestReceipts(proof.paymentIds);
      setIssued(true);setMessage('Struk resmi telah diterbitkan.');
    }catch(e){setMessage('Pembayaran sudah tercatat. '+(e instanceof Error?e.message:'Struk belum diterbitkan.')+' Jangan ulangi pembayaran.');}
    finally{inFlight.current=false;setBusy('');}
  }
  const issuedFor=useRef('');
  useEffect(()=>{
    const key=proof.paymentIds.join(',');
    if(valid&&access.pdfAvailable&&key!==issuedFor.current){issuedFor.current=key;void issue();}
  },[valid,access.pdfAvailable,transfer.roomTransferId]);
  async function download() {
    if(!valid||!active.current||inFlight.current)return;
    inFlight.current=true;setBusy('pdf');setSaved(null);setMessage('');
    try{
      const {downloadRoomTransferMiniPdf}=await import('@/lib/room-transfer-mini-pdf');
      const doc=await downloadRoomTransferMiniPdf({...proof,roomTransferId:transfer.roomTransferId});
      if(active.current){setSaved(doc);setMessage('PDF A5 siap. Periksa folder unduhan.');}
    }catch(e){setMessage(e instanceof Error?e.message:'PDF belum berhasil diunduh.');}
    finally{inFlight.current=false;setBusy('');}
  }
  async function print() {
    if(!valid||!active.current||inFlight.current)return;
    inFlight.current=true;setBusy('print');setMessage('');
    let popup:Window|null=null;
    try{
      const route=pos58GdiRoute();
      const folder=route?await selectPos58Inbox():null;
      if(!route)popup=openReceiptPrintWindow();
      const doc=await loadPaymentConfirmation(proof.transactionId,supabase);
      selectSupplementalPayments(doc,proof);await revalidatePaymentConfirmation(doc,supabase);
      if(!active.current)throw Error('Akses berubah; cetak dibatalkan.');
      if(route&&folder){const handle=folder;if(!active.current)throw Error('Akses berubah; cetak dibatalkan.');
        if(route==='physical')await openPos58OfficialPrint(proof.paymentIds,handle);
        else await openPos58OfficialPreview(proof.paymentIds,handle);
      }else if(popup)await printReceiptBatch(proof.paymentIds,popup,keys.current);
      setIssued(true);setMessage('Struk disiapkan. Periksa hasil printer atau pratinjau.');
    }catch(e){if(popup&&!popup.closed)popup.close();setMessage(e instanceof Error?e.message:'Struk belum dapat disiapkan.');}
    finally{inFlight.current=false;setBusy('');}
  }
  return <PopupBerhasil
    title="Pindah Kamar Berhasil!"
    subtitle={transfer.mode === 'booking'
      ? 'Booking berhasil dipindahkan ke kamar tujuan.'
      : 'Tamu telah dipindahkan ke kamar tujuan.'}
    number={transfer.transactionNumber}
    onClose={()=>{if(!inFlight.current)onClose();}}>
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
    {transfer.charge>0 ? <div className="co-proof-area">
      {!valid ? <p role="alert" className="co-proof-info">Pembayaran sudah tercatat tetapi referensi bukti belum lengkap. Buka Detail Transaksi, jangan ulangi pembayaran.</p> : <>
        <div className="co-proof-buttons">
          <Button type="button" variant="outline" disabled={Boolean(busy)||!access.pdfAvailable} onClick={()=>void download()}><FileText className="size-5"/>{busy==='pdf'?'Mengunduh…':'Unduh PDF A5'}</Button>
          <Button type="button" variant="outline" disabled={Boolean(busy)||!access.pdfAvailable||(!access.thermalAvailable&&!pos58GdiRoute())} onClick={()=>void print()}><Printer className="size-5"/>{busy==='print'?'Menyiapkan…':'Cetak Struk 58 mm'}</Button>
        </div>
        {!issued&&<Button type="button" variant="outline" disabled={Boolean(busy)||!access.pdfAvailable} onClick={()=>void issue()}>{busy==='issue'?'Menerbitkan…':'Terbitkan Ulang Struk'}</Button>}
        <SupplementalProofWhatsApp proof={proof} saved={saved} disabled={Boolean(busy)}/>
      </>}
      {message&&<p role="status" className="co-proof-info">{message}</p>}
    </div>:<p className="co-proof-info">Tidak ada biaya tambahan; tidak ada struk pembayaran baru.</p>}
    <div className="cib-actions cib-actions-single">
      <Button type="button" className="cib-digital" disabled={Boolean(busy)} onClick={onClose}>Selesai</Button>
    </div>
  </PopupBerhasil>;
}
