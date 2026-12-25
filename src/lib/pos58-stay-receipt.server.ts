import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { ChargeGroup, ReceiptPaymentRow, StayActionBatch } from './receipt-payment-groups.server';
import { withVerifiedPos58ChargeDetails } from './pos58-charge-details.server';

type Obj = Record<string, unknown>;
const record = (v: unknown): Obj | null => v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : null;
const validText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 96 && !/[\p{C}\p{Zl}\p{Zp}<>]/u.test(v) && v.trim() !== '-';
const missing = (): never => { throw new Error('Rincian Tindakan Menginap belum dapat diverifikasi. Struk tidak dikirim; gunakan permintaan yang sama setelah diperiksa.'); };

async function roomLabel(client: SupabaseClient<Database>, roomId: string) {
  const room = await client.from('rooms').select('id,room_number,room_type_id').eq('id', roomId).maybeSingle();
  if (room.error || !room.data || room.data.id !== roomId || !validText(room.data.room_number)) return missing();
  const type = await client.from('room_types').select('id,name').eq('id', room.data.room_type_id).maybeSingle();
  if (type.error || !type.data || type.data.id !== room.data.room_type_id || !validText(type.data.name)) return missing();
  return { number: room.data.room_number, type: type.data.name };
}

// Called only after prepare_receipt_gdi authorized the anchor payment, actor
// and terminal, and after the group was matched to the server batch record.
// Paid actions reuse the exact per-charge verification; an action without a
// fee is described from the batch record itself. Read-only; nothing is stored.
export async function withVerifiedPos58StayActions(
  bound: Obj, stay: StayActionBatch, members: readonly ReceiptPaymentRow[],
  charges: readonly ChargeGroup[], client: SupabaseClient<Database>,
): Promise<Obj> {
  const snap = record(bound['receipt_snapshot']), current = record(snap?.['current_payment']);
  if (!snap || !current || !members.length || members.at(-1)!.id !== bound['payment_id']) return missing();
  const paid = new Map<string, Obj>();
  for (const eventId of new Set(members.map(p => p.charge_event_id))) {
    const charge = charges.find(c => c.id === eventId);
    const payment = members.filter(p => p.charge_event_id === eventId).at(-1);
    if (!charge || !payment || !['room_transfer', 'extend', 'extra_guest'].includes(charge.kind ?? '') || paid.has(charge.kind!)) return missing();
    const probe = await withVerifiedPos58ChargeDetails({
      ...bound, payment_id: payment.id,
      receipt_snapshot: { current_payment: { method: payment.method, amount: payment.amount, kind: payment.kind, created_at: payment.created_at, charge_kind: charge.kind } },
    }, client);
    const details = record(record(probe['receipt_snapshot'])?.['verified_charge_details']);
    if (!details || details['kind'] !== charge.kind || details['event_amount'] !== charge.amount) return missing();
    paid.set(charge.kind!, details);
  }
  const fee = (kind: string) => { const amount = paid.get(kind)?.['event_amount']; return typeof amount === 'number' ? amount : 0; };
  if (fee('room_transfer') !== stay.move_fee || fee('extend') !== stay.extend_fee || fee('extra_guest') !== stay.guest_fee ||
      (stay.package_id ? !paid.has('extend') : paid.has('extend')) ||
      (!stay.target_room_id && paid.has('room_transfer')) || (stay.add_count < 1 && paid.has('extra_guest'))) return missing();
  const actions: Obj[] = [];
  if (stay.target_room_id) {
    if (paid.has('room_transfer')) actions.push(paid.get('room_transfer')!);
    else {
      if (stay.target_room_id === stay.room_id) return missing();
      const [source, target] = await Promise.all([roomLabel(client, stay.room_id), roomLabel(client, stay.target_room_id)]);
      actions.push({ kind: 'room_transfer', event_amount: 0, source_room: source.number, source_type: source.type, target_room: target.number, target_type: target.type });
    }
  }
  if (stay.package_id) {
    const extend = paid.get('extend')!;
    if (typeof extend['deadline_after'] !== 'string' || Date.parse(extend['deadline_after']) !== Date.parse(stay.new_deadline)) return missing();
    actions.push(extend);
  }
  if (stay.add_count > 0) {
    if (paid.has('extra_guest')) actions.push(paid.get('extra_guest')!);
    else if (stay.guest_count >= 1) actions.push({ kind: 'extra_guest', event_amount: 0, previous_guest_count: stay.guest_count, added_count: stay.add_count, current_guest_count: stay.guest_count + stay.add_count });
    else return missing();
  }
  if (actions.length < 2 || actions.reduce((sum, a) => sum + (a['event_amount'] as number), 0) !== stay.total) return missing();
  const { verified_charge_details: _single, ...rest } = snap;
  return { ...bound, receipt_snapshot: { ...rest, verified_stay_actions: actions } };
}
