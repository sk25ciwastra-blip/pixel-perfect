// Source-only regression for new Booking transfer. No Cloud writes.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const read=path=>readFileSync(path,'utf8');
const dashboard=read('src/routes/index.tsx');
const booking=read('src/routes/booking.tsx');
const revision=read('src/components/booking-revision-dialog.tsx');
const rpc=read('supabase/pending/20261203_booking_room_transfer_same_type.sql');
const popup=read('src/components/pindah-kamar-berhasil.tsx');
const style=read('src/components/pindah-kamar-reference.css');
const guestStyle=read('src/components/tambah-tamu-reference.css');

assert.ok(dashboard.includes('terisi ? "Tindakan Menginap" : "Tindakan Booking"'));
assert.ok(dashboard.includes('disabled={!stayActionAllowed}'));
assert.ok(dashboard.includes('!training.is_training && !isCheckoutTraining'));
assert.ok(dashboard.includes('stayActionItem.status === "booking"'));
assert.ok(dashboard.includes('disabled={!stayActionItem.scheduled_check_out || Date.parse(stayActionItem.scheduled_check_out)<=sekarang}'));
assert.ok(dashboard.includes('pindah:stayActionItem.id'), 'Dashboard sends Booking UUID to management modal');
assert.ok(dashboard.includes('!training.is_training && !isCheckoutTraining'), 'Training role cannot transfer');
assert.ok(dashboard.includes('db-booking-transfer-action'), 'Distinct button in Booking row');
assert.ok(!dashboard.includes("rpc('reassign_booking_room'"), 'Dashboard never submits a mutation directly');
assert.ok(booking.includes('pindah?: string | undefined'), 'Input deep-link is validated as UUID');
assert.ok(booking.includes('dashboardMoveOpened.current === bookingToMove'), 'Deep link must open only once');
assert.ok(booking.includes('openRoomTransfer(tx.id)'), 'Deep link opens explicit modal for Booking or active stay');
assert.ok(booking.includes('Pindah Kamar Saat Menginap') && booking.includes('<BookingRevisionDialog'), 'Popup distinguishes Booking from active stay');
assert.ok(booking.includes('eligibleTransferRooms(transferBooking, rooms.rows, transactions.rows, sekarang)'), 'READY rooms and schedule preflight across room types');
assert.ok(booking.includes('roomTransferQuote({'), 'Owner fee matrix is quoted from official tariff catalog');
assert.ok(booking.includes("const packagePrices = useTable('package_room_type_prices')"), 'Never guess room tariff');
assert.ok(booking.includes('!isTraining'), 'Training excluded from local transfer');
assert.ok(booking.includes('transferConfirmation !== transferBooking.transaction_number'), 'Require exact ID confirmation');
assert.ok(booking.includes('transferReason.trim().length < 10'), 'Reason required');
assert.ok(!booking.includes("rpc('reassign_booking_room'") && revision.includes("rpc(override?'revise_booking_owner':'revise_booking'"), 'Booking uses unified audited RPC');
assert.ok(booking.includes('transactions.refresh(), rooms.refresh(), payments.refresh()'), 'Reload room assignment, invoice and payments after success');
assert.ok(!booking.includes('update({room_id:'), 'No raw client-side room mutation');
assert.ok(booking.includes('Ubah Booking</button>'), 'Booking list exposes action');
assert.ok(booking.includes('disabled={transferBusy || rooms.loading || transactions.loading || packagePrices.loading}'), 'Loading catalog blocks unsafe target selection');
assert.ok(booking.includes("rpc('transfer_room_with_charge'"), 'CHECK-IN transfer still uses atomic RPC');
assert.ok(dashboard.includes('db-room-stay-transfer-action'), 'Occupied room exposes transfer action');
assert.ok(booking.includes('Ubah Booking Sebelum Check-in'), 'Check-in popup allows pre-arrival room transfer');
assert.ok(booking.includes('transferSecondMethod'), 'Paid move supports two payment methods');
assert.ok(booking.includes('transferRequestKey'), 'Paid move has stable retry idempotency');
assert.ok(!dashboard.includes("rpc('transfer_room_with_charge'"), 'Dashboard only navigates, never writes money');
assert.ok(rpc.includes('SECURITY DEFINER') && rpc.includes("SET search_path TO ''"), 'Function is scoped');
assert.ok(rpc.includes('public.finance_is_booking_operator(actor)'), 'RBAC server');
assert.ok(rpc.includes('public.finance_training_is_restricted(actor)'), 'Training protected server');
assert.ok(rpc.includes('FOR UPDATE'), 'Atomic row locks used');
assert.ok(rpc.includes("destination.status <> 'ready'"), 'READY guard server');
assert.ok(rpc.includes('source_room.room_type_id IS DISTINCT FROM destination.room_type_id'), 'No implicit upgrade/downgrade');
assert.ok(rpc.includes("other.status = 'check_in'"), 'No double occupancy');
assert.ok(rpc.includes("other.status = 'booking'"), 'No overlapping reservations');
assert.ok(rpc.includes("booked.status <> 'booking'"), 'No post Check-in transfers');
assert.ok(rpc.includes("booked.scheduled_check_out <= booked.scheduled_check_in"), 'No malformed schedules');
assert.ok(rpc.includes('clock_timestamp() >= booked.scheduled_check_out'), 'Expired Booking rejected');
assert.ok(rpc.includes("action,entity_type,entity_id,description"), 'Audit is recorded');
assert.ok(rpc.includes("'booking_room_reassigned'"), 'Explicit audit action');
assert.ok(rpc.includes("SET room_id = destination.id"), 'Only transaction.room_id is changed');
assert.ok(!rpc.includes('UPDATE public.payments'), 'Never rewrite historic payments');
assert.ok(!rpc.includes('UPDATE public.rooms'), 'Never rewrite HK status');
assert.ok(!rpc.includes('SET price_snapshot'), 'Never reprice Booking');
// Owner 6 Dec: match Tambah Tamu's form typography/colors without growing dialog.
const transferStart=booking.indexOf('{transferBooking && canTransferBooking && (');
const successStart=booking.indexOf('{transferSuccess && (',transferStart);
assert.ok(transferStart>0 && successStart>transferStart,'Transfer form and success are independent dialogs');
const transferForm=booking.slice(transferStart,successStart);
assert.ok(booking.includes("import '@/components/tambah-tamu-reference.css'") &&
  booking.includes("import '@/components/pindah-kamar-reference.css'"),'Shared official form styles imported');
for(const token of ['extra-guest-reference transfer-room-reference','extra-guest-heading',
  'extra-guest-subtitle','extra-guest-field-label',
  'extra-guest-input','extra-guest-summary','extra-guest-payment-title',
  'extra-guest-footer','extra-guest-cancel','extra-guest-primary']){
  assert.ok(transferForm.includes(token),'Transfer form follows Tambah Tamu style '+token);
}
assert.ok(!transferForm.includes('extra-guest-close') && transferForm.includes('onClick={closeRoomTransfer}>Batal</Button>'), 'Owner-approved controlled close uses Batal instead of a duplicate X');
assert.ok(transferForm.includes('max-w-lg space-y-4 overflow-y-auto rounded-2xl border p-5') &&
  transferForm.includes("style={{maxHeight:'90dvh'}}"),
  'Owner-approved current popup width, padding and maximum height are untouched');
assert.ok(!transferForm.includes('text-[#665c4f]') && !transferForm.includes('border-[#cdbd9f]'),
  'Transfer form uses common design colors, not old hardcoded text/input colors');
assert.ok(guestStyle.includes('font-family: var(--font-sans)') &&
  guestStyle.includes('color: var(--checkin-ink)') &&
  style.includes('font-family: var(--font-sans)'),
  'Consistent font family and Check-in color palette');
assert.ok(popup.includes('import { PopupBerhasil }') &&
  popup.includes('<PopupBerhasil') &&
  popup.includes('title="Pindah Kamar Berhasil!"'),
  'Success directly reuses Check-in Berhasil shell and official logo/checkmark');
assert.ok(popup.includes('cib-details') && popup.includes('cib-total') &&
  popup.includes('cib-actions') && popup.includes('Selesai'),
  'Premium success shows source/destination, fee and close action');
assert.ok(booking.includes('setTransferSuccess({') && booking.includes('setTransferBookingId(\'\');') &&
  booking.includes('PindahKamarBerhasil transfer={transferSuccess}'),
  'Success shown only after committed room transfer, not a separate toast');
const rpcSuccess=booking.indexOf("if (error) {",booking.indexOf("rpc('transfer_room_with_charge'"));
const popupSuccess=booking.indexOf("setTransferSuccess({",rpcSuccess);
assert.ok(rpcSuccess>=0 && popupSuccess>rpcSuccess,
  'Error response is handled before presenting success');
assert.ok(booking.includes('Promise.allSettled([transactions.refresh(), rooms.refresh(), payments.refresh()])') &&
  booking.includes('refreshFailed: true'),
  'Post-commit readback failure cannot trigger another paid transfer or false failure');
assert.ok(!popup.includes("rpc('transfer_room_with_charge'") && !popup.includes("rpc('reassign_booking_room'"),
  'Success popup never writes a second transfer or charge');
console.log('PASS: Booking revision has separate audited path; active-stay transfer remains unchanged');

const ownerSql=read('supabase/pending/20261225_booking_owner_pin.sql');
assert.ok(booking.includes('canOwnerOverride={canManageBooking&&!isTraining}'));
assert.ok(revision.includes('const override = canOwnerOverride &&'));
assert.ok(revision.includes('...(override?{_pin:pin}:{})'));
assert.ok(ownerSql.includes('b25_owner_checkout_private.require_owner()'));
assert.ok(ownerSql.includes('b25_owner_checkout_private.verify_pin(actor,_pin)'));
assert.ok(ownerSql.indexOf('verify_pin(actor,_pin)') < ownerSql.lastIndexOf('RETURN booking_revision_private.revise_owner('));
assert.ok(ownerSql.includes("IF verdict<>'OK' THEN RETURN"));
assert.ok(ownerSql.includes('FROM PUBLIC,anon,authenticated,service_role'));
assert.ok(ownerSql.includes('Kamar bentrok dengan Booking atau hunian aktif'));
assert.ok(ownerSql.includes("'owner_booking_revision_override'"));
