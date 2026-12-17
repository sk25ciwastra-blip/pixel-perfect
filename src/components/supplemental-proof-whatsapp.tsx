import { useEffect,useRef,useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePeran } from '@/lib/peran';
import { canUseConfirmationPdf } from '@/lib/payment-confirmation-access';
import { reserveConfirmationWhatsAppWindow,type ConfirmationWhatsAppWindow } from '@/lib/payment-confirmation-whatsapp';
import { revalidatePaymentConfirmation } from '@/lib/payment-confirmation-data';
import { supabase } from '@/integrations/supabase/client';
import type { ConfirmationDocument } from '@/lib/payment-confirmation-actions';
import { selectSupplementalPayments,supplementalLabels,type SupplementalProof } from '@/lib/supplemental-payment-proof';
import { whatsAppReservationRecipient } from '@/lib/whatsapp';
import { rupiah } from '@/lib/data-contoh';

/** Explicit click-to-chat only; the downloaded PDF must be attached by the operator. */
export function SupplementalProofWhatsApp({proof,saved,disabled=false}:{proof:SupplementalProof;saved:ConfirmationDocument|null;disabled?:boolean}) {
  const {siap,masuk,posisiKode,training}=usePeran();
  const allowed=canUseConfirmationPdf(siap,masuk,posisiKode,training.status);
  const current=useRef({allowed,saved,proof});current.current={allowed,saved,proof};
  const pending=useRef<ConfirmationWhatsAppWindow|null>(null);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  useEffect(()=>()=>{pending.current?.close();pending.current=null;},[]);
  async function open() {
    if(!allowed||!saved||busy||pending.current||disabled)return;
    let popup:ConfirmationWhatsAppWindow|null=null;
    try{
      selectSupplementalPayments(saved,proof);
      const phone=whatsAppReservationRecipient(saved.guest.phone??'');
      if(!phone)throw Error('Nomor WhatsApp tamu belum valid.');
      popup=reserveConfirmationWhatsAppWindow();pending.current=popup;setBusy(true);setMessage('');
      await revalidatePaymentConfirmation(saved,supabase);
      if(pending.current!==popup||!current.current.allowed||current.current.saved!==saved)
        throw Error('Sesi atau dokumen berubah. Unduh bukti kembali.');
      selectSupplementalPayments(saved,current.current.proof);
      popup.navigate(phone,[
        'Halo Kak '+saved.guest.name+', kami dari Baturaden 25 Homestay.',
        'Berikut bukti pembayaran '+supplementalLabels[proof.kind]+' '+rupiah(proof.chargeTotal)+' untuk '+proof.transactionNumber+'.',
        'Terima kasih.'
      ].join('\n'));
      setMessage('Lampirkan PDF yang sudah diunduh, lalu kirim di WhatsApp.');
    }catch(e){popup?.close();setMessage(e instanceof Error?e.message:'WhatsApp belum dapat dibuka.');}
    finally{if(pending.current===popup)pending.current=null;setBusy(false);}
  }
  return <div className="space-y-1">
    <Button type="button" variant="outline" className="w-full" disabled={!allowed||!saved||disabled||busy} onClick={()=>void open()}>
      <MessageCircle className="size-4"/>{busy?'Memverifikasi…':'Buka WhatsApp Tamu'}
    </Button>
    <p className="co-proof-info">{message||'Unduh PDF dahulu, lalu lampirkan secara manual di WhatsApp.'}</p>
  </div>;
}
