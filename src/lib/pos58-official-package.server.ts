import { createPrivateKey, sign } from 'node:crypto';
import { z } from 'zod';

const id = z.string().uuid().transform(value => value.toLowerCase());
const text = z.string().min(1).max(96).regex(/^[^\p{C}\p{Zl}\p{Zp}<>]+$/u).refine(value => value.trim().length > 0);
const money = z.number().int().min(0).max(999_999_999);
const time = z.string().datetime({ offset: true });
const count = z.number().int().min(1).max(1000);
const chargeDetails = z.discriminatedUnion('kind', [
  z.object({kind:z.literal('room_transfer'),event_amount:money,source_room:text,target_room:text,source_type:text,target_type:text}).strict(),
  z.object({kind:z.literal('extra_guest'),event_amount:money,previous_guest_count:count,added_count:count,current_guest_count:count}).strict(),
  z.object({kind:z.literal('extend'),event_amount:money,extend_package:text,deadline_before:time,deadline_after:time}).strict(),
  z.object({kind:z.literal('overtime'),event_amount:money,deadline_before:time,hours_billed:count,hourly_rate:money}).strict(),
]);
const paymentComponent=z.object({payment_id:id,method:z.enum(['Cash','QRIS','Transfer']),amount:money.positive(),created_at:time}).strict();
const payment = z.object({
  payment_id:id.optional(),
  method: z.enum(['Cash', 'QRIS', 'Transfer']),
  amount: money,
  kind: text,
  charge_kind: z.enum(['extra_guest','room_transfer','extend','overtime']).nullish(),
  created_at: time,
});
function cleanPayment(raw: z.infer<typeof payment>) {
  const { charge_kind, payment_id: _paymentId, ...rest } = raw;
  return charge_kind ? { ...rest, charge_kind } : rest;
}
const snapshot = z.object({
  // Optional frozen presentation data: never read guest identity from browser input.
  guest: z.object({name: z.unknown().optional(), phone: z.unknown().optional()}).nullish(),
  served_by: z.object({name: z.unknown().optional()}).nullish(),
  guest_count: z.unknown().optional(),
  verified_charge_details: chargeDetails.optional(),
  verified_payment_components:z.array(paymentComponent).min(2).max(6).optional(),
  verified_stay_actions:z.array(chargeDetails).min(2).max(3).optional(),
  verified_room_at_payment: z.object({number:text,type:text}).strict().optional(),
  day_mode: z.unknown().optional(),
  registration_number: text,
  payment_reference: text,
  transaction_type: z.enum(['BOOKING', 'WALK_IN']),
  room: z.object({ number: text, type: text }),
  package: text,
  scheduled_check_in: time.nullish(),
  scheduled_check_out: time.nullish(),
  actual_check_in: time.nullish(),
  actual_check_out: time.nullish(),
  estimated_check_out: time.nullish(),
  current_payment: payment,
  payment_history: z.array(payment).max(20).default([]),
  total_bill: money,
  total_paid: money,
  // LIVE adapter explicitly identifies its legacy gross total; STAGING uses net.
  total_paid_basis: z.enum(['gross', 'net']).default('net'),
  gross_paid: money.optional(),
  outstanding_balance: money,
  extra_guest_charge: money.default(0),
  room_transfer_charge: money.default(0),
  extend_charge: money.default(0),
  overtime_charge: money.default(0),
  refund_total: money.default(0),
  payment_status: text,
});

const verifiedRequest = z.object({
  receipt_id: id,
  payment_id: id,
  actor_id: id,
  transaction_number: text,
  print_request_id: id,
  print_no: z.number().int().min(1).max(9999),
  receipt_snapshot: snapshot,
}).strict();

/**
 * Accept canonical PEM, PEM with flattened/escaped line breaks from a secret
 * form, or explicitly tagged PKCS#8 DER base64. Never log the secret or an
 * underlying parser exception. No weakening of the existing RSA requirements.
 */
export function readPos58PrivateKey(secret: string) {
  try {
    if (typeof secret !== 'string' || secret.length > 20000) throw new Error();
    const normalized = secret.trim().replace(/\\r\\n|\\n|\\r/g, '\n').trim();
    const pem = /^-----BEGIN (PRIVATE KEY|RSA PRIVATE KEY)-----\s*([\s\S]+?)\s*-----END \1-----$/.exec(normalized);
    const tagged = /^PKCS8_BASE64:([A-Za-z0-9+/=\s]+)$/.exec(normalized);
    if (!pem && !tagged) throw new Error();
    const b64 = (pem?.[2] ?? tagged![1]!).replace(/\s/g, '');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length % 4 !== 0) throw new Error();
    const der = Buffer.from(b64, 'base64');
    if (der.length < 500 || der.length > 5000 || der.toString('base64') !== b64) throw new Error();
    const type = pem?.[1] === 'RSA PRIVATE KEY' ? 'pkcs1' : 'pkcs8';
    const label = type === 'pkcs1' ? 'RSA PRIVATE KEY' : 'PRIVATE KEY';
    const canonical = '-----BEGIN '+label+'-----\n'+b64.match(/.{1,64}/g)!.join('\n')+'\n-----END '+label+'-----\n';
    // Runtime implementations differ in their PEM handling. Use DER explicitly
    // if supported, then try the equivalent canonical PEM, not another key.
    let key: ReturnType<typeof createPrivateKey>;
    try { key = createPrivateKey({key:der,format:'der',type}); }
    catch { key = createPrivateKey(canonical); }
    const bits = key.asymmetricKeyDetails?.modulusLength ?? 0;
    if (key.asymmetricKeyType !== 'rsa' || bits < 2048 || bits > 4096 ||
        key.asymmetricKeyDetails?.publicExponent !== 65537n) throw new Error();
    return key;
  } catch {
    throw new Error('Kunci keamanan POS58 tidak valid. Owner perlu memeriksa Secret; tidak ada paket cetak yang dikirim.');
  }
}

/**
 * Offline preparation only. A future authenticated server adapter must supply
 * the verified RPC bindings. Keep this off any browser-callable endpoint.
 */
function signPos58Official(input: unknown, terminalId: string, privateKeyPem: string | ReturnType<typeof createPrivateKey>, mode: 'preview' | 'physical', now: number, layout?: 'compact_charge') {
  const request = verifiedRequest.parse(input);
  if (terminalId.length !== 44 || !/^[A-Za-z0-9+/]{43}=$/.test(terminalId)) {
    throw new Error('ID terminal tidak valid.');
  }
  const key = typeof privateKeyPem === 'string' ? readPos58PrivateKey(privateKeyPem) : privateKeyPem;
  const bits = key.asymmetricKeyDetails?.modulusLength ?? 0;
  if (key.type !== 'private' || key.asymmetricKeyType !== 'rsa' || bits < 2048 || bits > 4096 ||
      key.asymmetricKeyDetails?.publicExponent !== 65537n) throw new Error('Kunci keamanan POS58 tidak valid.');
  const receipt = request.receipt_snapshot;
  if (layout === 'compact_charge' && (!['extra_guest', 'extend', 'overtime'].includes(receipt.current_payment.charge_kind ?? '') || receipt.current_payment.amount <= 0)) {
    throw new Error('Snapshot bukan pembayaran biaya tambahan yang sah.');
  }
  const components=receipt.verified_payment_components;
  const stay=receipt.verified_stay_actions;
  let history=receipt.payment_history;
  let groupedAmount=receipt.current_payment.amount;
  if(components){
    const last=components.at(-1)!, before=components.slice(0,-1);
    const current=receipt.current_payment;
    const stayKinds=stay?.map(a=>a.kind as string);
    if(new Set(components.map(p=>p.payment_id)).size!==components.length ||
      (!stay && (components.length!==2 || new Set(components.map(p=>p.method)).size!==2)) ||
      last.payment_id!==request.payment_id || last.method!==current.method || last.amount!==current.amount ||
      Date.parse(last.created_at)!==Date.parse(current.created_at) ||
      before.some(part=>{
        const earlier=history.filter(p=>p.payment_id===part.payment_id);
        return earlier.length!==1 || earlier[0]!.method!==part.method || earlier[0]!.amount!==part.amount ||
          Date.parse(earlier[0]!.created_at)!==Date.parse(part.created_at) ||
          (stayKinds ? !stayKinds.includes(earlier[0]!.charge_kind??'') : (earlier[0]!.charge_kind??null)!==(current.charge_kind??null));
      }))throw Error('Komponen pembayaran gabungan tidak cocok dengan snapshot.');
    groupedAmount=components.reduce((sum,p)=>sum+p.amount,0);
    history=history.filter(p=>!before.some(part=>part.payment_id===p.payment_id));
  }
  // One confirmation of several stay actions: every action comes from the
  // verified server record and the action fees must equal the money received.
  if(stay && (layout || receipt.verified_charge_details || new Set(stay.map(a=>a.kind)).size!==stay.length ||
      !stay.some(a=>a.kind===receipt.current_payment.charge_kind && a.event_amount>0) ||
      stay.reduce((sum,a)=>sum+a.event_amount,0)!==groupedAmount ||
      stay.some(a=>a.kind==='overtime' ||
        (a.kind==='extra_guest' && a.previous_guest_count+a.added_count!==a.current_guest_count) ||
        (a.kind==='extend' && (a.event_amount<=0 || Date.parse(a.deadline_after)<=Date.parse(a.deadline_before))))))
    throw Error('Rincian Tindakan Menginap tidak cocok dengan pembayaran.');
  const event = receipt.verified_charge_details;
  if (event && (event.kind !== receipt.current_payment.charge_kind || event.event_amount < groupedAmount || (components && event.event_amount!==groupedAmount) ||
      (event.kind === 'extra_guest' && event.previous_guest_count + event.added_count !== event.current_guest_count) ||
      (event.kind === 'extend' && Date.parse(event.deadline_after) <= Date.parse(event.deadline_before)) ||
      (event.kind === 'overtime' && (event.hourly_rate <= 0 || event.hours_billed * event.hourly_rate !== event.event_amount)))) {
    throw new Error('Rincian aksi pembayaran POS58 tidak cocok.');
  }
  const netPaid = receipt.total_paid_basis === 'gross'
    ? receipt.total_paid - receipt.refund_total : receipt.total_paid;
  const grossPaid = netPaid + receipt.refund_total;
  if (netPaid < 0 || !Number.isSafeInteger(grossPaid) || grossPaid > 999_999_999 ||
      (receipt.gross_paid !== undefined && receipt.gross_paid !== grossPaid) ||
      netPaid > receipt.total_bill || receipt.outstanding_balance !== receipt.total_bill - netPaid) {
    throw new Error('Total pembayaran dan refund snapshot tidak cocok.');
  }
  if(components && (grossPaid<groupedAmount || groupedAmount>receipt.total_bill || (receipt.current_payment.charge_kind && !event && !stay)))throw Error('Total kelompok pembayaran tidak cocok.');
  const booking = receipt.transaction_type === 'BOOKING';
  const checkIn = booking ? receipt.scheduled_check_in : receipt.actual_check_in;
  const checkOut = receipt.actual_check_out ?? (booking ? receipt.scheduled_check_out : receipt.estimated_check_out);
  if (!checkIn) throw new Error('Waktu check-in snapshot tidak tersedia.');
  const displayDetails: Record<string,string|number> = {};
  for (const [field,value] of Object.entries({
    guest_name: receipt.guest?.name, guest_phone: receipt.guest?.phone,
    served_by_name: receipt.served_by?.name,
  })) {
    const valid = text.safeParse(value);
    if (valid.success) displayDetails[field] = valid.data;
  }
  const count = z.number().int().min(1).max(1000).safeParse(receipt.guest_count);
  if(count.success) displayDetails['guest_count']=count.data;
  if(receipt.day_mode==='weekday'||receipt.day_mode==='weekend'||receipt.day_mode==='new_year') displayDetails['day_mode']=receipt.day_mode;
  const payload = {
    schema: mode === 'preview' ? 'pos58-official-preview-v1' : 'pos58-official-print-v1',
    ...(layout === 'compact_charge' ? { layout } : {}),
    terminal_id: terminalId,
    receipt_id: request.receipt_id,
    payment_id: request.payment_id,
    actor_id: request.actor_id,
    print_request_id: request.print_request_id,
    print_no: request.print_no,
    transaction_number: request.transaction_number,
    registration_number: receipt.registration_number,
    payment_reference: receipt.payment_reference,
    transaction_type: receipt.transaction_type,
    room: (!receipt.current_payment.charge_kind ? receipt.verified_room_at_payment?.number : undefined) ?? receipt.room.number,
    room_type: (!receipt.current_payment.charge_kind ? receipt.verified_room_at_payment?.type : undefined) ?? receipt.room.type,
    package_name: receipt.package,
    ...(Object.keys(displayDetails).length ? { display_details: displayDetails } : {}),
    ...(event ? { charge_details: event } : {}),
    check_in: checkIn,
    check_out: checkOut ?? null,
    current_payment: cleanPayment(receipt.current_payment),
    payment_history: history.map(cleanPayment),
    ...(stay ? {stay_actions:stay} : {}),
    ...(components ? {payment_components:components} : {}),
    total_bill: receipt.total_bill,
    total_paid: netPaid,
    outstanding_balance: receipt.outstanding_balance,
    extra_guest_charge: receipt.extra_guest_charge,
    ...(receipt.room_transfer_charge > 0 ? { room_transfer_charge: receipt.room_transfer_charge } : {}),
    ...(receipt.extend_charge > 0 ? { extend_charge: receipt.extend_charge } : {}),
    ...(receipt.overtime_charge > 0 ? { overtime_charge: receipt.overtime_charge } : {}),
    ...(receipt.refund_total > 0 ? { refund_total: receipt.refund_total } : {}),
    payment_status: receipt.payment_status,
    expires_at_ms: now + 5 * 60 * 1000,
  };
  const bytes = Buffer.from(JSON.stringify(payload), 'utf8');
  if (bytes.length > 10_000) throw new Error('Snapshot terlalu besar untuk pratinjau POS58.');
  const marker = mode === 'preview' ? 'B25POS58O1' : 'B25POS58P1';
  return `${marker}.${bytes.toString('base64')}.${sign('RSA-SHA256', bytes, key).toString('base64')}`;
}

/** The preview signature is never a physical print authorization. */
export function signPos58OfficialPreview(input: unknown, terminalId: string, privateKeyPem: string, now = Date.now(), layout?: 'compact_charge') {
  return signPos58Official(input, terminalId, privateKeyPem, 'preview', now, layout);
}

/** Separate signed authorization: server feature gate + physical-only key required. */
export function signPos58OfficialPhysical(input: unknown, terminalId: string, privateKeyPem: string | ReturnType<typeof createPrivateKey>, now = Date.now(), layout?: 'compact_charge') {
  return signPos58Official(input, terminalId, privateKeyPem, 'physical', now, layout);
}
