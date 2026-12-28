import { supabase } from '@/integrations/supabase/client';
import { rpc } from './data-live';
import { whatsAppReservationRecipient } from './whatsapp';
import { roomContactKind, renderRoomContact } from './whatsapp-smart-templates';
import { renderWhatsAppTemplate } from './whatsapp-template-core';

type Intent = 'room' | 'checkout';
type Expected = { id: string; number: string; guestId: string; roomId: string };
export type PreparedContact = { phone: string; message?: string; warning?: string };

/** Fresh RLS reads only; no transaction/charge writes and no send. Refuses stale
 * guest/room identity, non-live records, session change and expired context. */
export async function prepareSmartContact(expected: Expected, intent: Intent, allowed: () => boolean): Promise<PreparedContact> {
  if (!allowed()) throw Error('Akses pesan belum tersedia.');
  const auth = await supabase.auth.getUser();
  const actor = auth.data.user?.id;
  if (auth.error || !actor) throw Error('Sesi tidak dapat diverifikasi.');
  async function read() {
    const {data:t,error} = await supabase.from('transactions')
      .select('id,transaction_number,status,scheduled_check_in,ends_at,checked_out_at,guest_id,room_id,demo_archived_at')
      .eq('id',expected.id).single();
    if (error || !t || t.transaction_number !== expected.number || t.guest_id !== expected.guestId || t.room_id !== expected.roomId || t.demo_archived_at)
      throw Error('Transaksi atau identitas tamu berubah; muat ulang Dashboard.');
    if (intent === 'checkout' ? t.status !== 'check_out' || !t.checked_out_at : !['check_in','booking'].includes(t.status) || Boolean(t.checked_out_at))
      throw Error('Status transaksi berubah; muat ulang Dashboard.');
    const [guest,room] = await Promise.all([
      supabase.from('guests').select('id,full_name,phone').eq('id',t.guest_id).single(),
      supabase.from('rooms').select('id,room_number').eq('id',t.room_id).single(),
    ]);
    const phone = whatsAppReservationRecipient(guest.data?.phone ?? '');
    if (guest.error || room.error || !guest.data?.full_name || !room.data?.room_number || !phone) throw Error('Nomor atau identitas tamu/kamar belum terverifikasi.');
    return {t, name:guest.data.full_name, room:room.data.room_number, phone};
  }
  const first = await read();
  const kind = intent === 'checkout' ? 'UCAPAN_TERIMA_KASIH' : roomContactKind(first.t,Date.now());
  const response = kind ? await rpc('read_active_whatsapp_reminder_template',{_kind:kind}) : null;
  const latest = await read();
  const currentKind = intent === 'checkout' ? 'UCAPAN_TERIMA_KASIH' : roomContactKind(latest.t,Date.now());
  if (JSON.stringify(first) !== JSON.stringify(latest) || kind !== currentKind) throw Error('Kondisi atau nomor tamu berubah. Silakan ulangi.');
  const again = await supabase.auth.getUser();
  if (again.error || again.data.user?.id !== actor || !allowed()) throw Error('Sesi berubah; WhatsApp tidak dibuka.');
  if (!kind) return {phone:latest.phone};
  const template = response?.data?.[0];
  if (response?.error || !template?.body || template.kind !== kind || !Number.isSafeInteger(template.revision) || template.revision <= 0)
    return {phone:latest.phone,warning:'Template resmi belum aktif atau akses ditolak. Chat dibuka tanpa template.'};
  const fresh = await rpc('read_active_whatsapp_reminder_template',{_kind:kind});
  if (fresh.error || fresh.data?.[0]?.revision !== template.revision || fresh.data?.[0]?.body !== template.body || !allowed())
    throw Error('Template atau akses berubah; coba kembali.');
  // The fresh read and timing gate must still agree just before rendering.
  if (intent === 'room' && roomContactKind(latest.t,Date.now()) !== kind) throw Error('Kondisi waktu berubah; ulangi.');
  try {
    const message = intent === 'checkout'
      ? renderWhatsAppTemplate('UCAPAN_TERIMA_KASIH',template.body,{NAMA_TAMU:latest.name,NOMOR_TRANSAKSI:latest.t.transaction_number,NOMOR_KAMAR:latest.room})
      : renderRoomContact(latest.t,latest.name,latest.room,template.body,Date.now());
    return {phone:latest.phone,message};
  } catch {
    return {phone:latest.phone,warning:'Data template belum lengkap. Chat dibuka tanpa template.'};
  }
}
