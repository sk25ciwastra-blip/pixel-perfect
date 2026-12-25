// Read-only source contract: Dashboard Booking → existing Check-in modal.
// No real transactions are touched; SQL is tested on disposable PostgreSQL.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = file => fs.readFileSync(file,'utf8');
const dashboard=read('src/routes/index.tsx');
const booking=read('src/routes/booking.tsx');
const deadline=read('src/lib/transaction-checkout-deadline.ts');
const migration=read('supabase/pending/20261203_booking_actual_duration_p12_p24.sql');
const proofTests=read('scripts/payment-confirmation.test.ts');

assert.ok(dashboard.includes('bookingCheckInReason'),'Booking readiness/role guard');
assert.ok(dashboard.includes('room.status !== "ready"'),'Housekeeping readiness gate');
assert.ok(dashboard.includes('disabled={Boolean(terisi) || !booking || Boolean(bookingCheckInReason)}'));
assert.ok(dashboard.includes('label={terisi ? "Tamu sudah Check-in" : booking ? bookingCheckInReason || "Check-in Booking" : "Check-in tidak tersedia"}'));
// The Dashboard now opens its dedicated local modal (approved earlier).
const dashboardModal=read('src/components/dashboard-booking-checkin.tsx');
assert.ok(dashboard.includes('onClick={() => { if (!terisi && booking && !bookingCheckInReason) setBookingCheckInId(booking.id); }}'), 'Booking row opens Dashboard modal');
assert.ok(dashboard.includes('<DashboardBookingCheckIn') && dashboard.includes('transactionId={bookingCheckInId}'), 'Selected booking reaches local modal');
assert.ok(dashboardModal.includes('if (busy || !actionable || !bill || bill.sisa > 0) return;'), 'Dashboard modal blocks check-in until full payment');
assert.ok(dashboardModal.includes("isTraining ? 'check_in_training_booking' : 'check_in_booking'"), 'Dashboard modal uses secured booking RPC');
assert.ok(!dashboard.includes('check_in_booking'), 'Dashboard must not write transaction or start a second RPC flow');
assert.ok(booking.includes('checkin?: string'),'Deep link is validated');
assert.ok(booking.includes('dashboardCheckInOpened.current === bookingToCheckIn'),'No duplicated modal entry');
assert.ok(booking.includes('openCheckIn(booking.id)'),'Existing payment/check-in modal reused');
assert.ok(booking.includes("isTraining ? 'check_in_training_booking' : 'check_in_booking'"));
assert.ok(booking.includes('if (selectedRemaining > 0)'),'Full payment required');
assert.ok(booking.includes("booking.status === 'booking' ? booking.scheduled_check_in : booking.started_at"));
assert.ok(booking.includes("booking.status === 'booking' ? booking.scheduled_check_out : booking.status === 'check_out' ? booking.checked_out_at : booking.ends_at"));
assert.ok(booking.includes('Batas Check-out tetap mengikuti jadwal Booking'));
assert.ok(dashboardModal.includes('Batas Check-out tetap mengikuti jadwal Booking'));
assert.ok(deadline.includes("packageTimeMode === 'duration_midnight_cap'"));
assert.ok(!deadline.includes("packageTimeMode === 'duration' || packageTimeMode"));
assert.ok(deadline.includes('return actualDeadline ?? planned'));
assert.ok(migration.includes("WHEN selected_package.time_mode = 'duration' THEN t.ends_at"));
assert.ok(migration.includes('ELSE LEAST(t.ends_at, selected_transaction.scheduled_check_out)'));
assert.ok(migration.includes("IF server_now >= selected_transaction.scheduled_check_out THEN"));
assert.ok(migration.includes("RAISE EXCEPTION 'Jadwal kamar bentrok dengan transaksi lain'"));
assert.ok(migration.includes('already_paid < selected_transaction.price_snapshot'));
assert.ok(migration.includes("IF NOT public.finance_is_booking_operator(auth.uid())"));
assert.ok(migration.includes("r.status = 'ready'"));
assert.ok(migration.includes("status = 'occupied'"));
assert.ok(!migration.includes('UPDATE public.payments'));
assert.ok(proofTests.includes("P24 booked stay preserves agreed checkout"));
console.log('PASS: secured Booking entrypoints, confirmed deadline notice, historical migration contract preserved');
