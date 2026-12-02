// Source-only regression: presentation of Status Kamar, no DB writes.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const view=readFileSync('src/routes/index.tsx','utf8');
const css=readFileSync('src/components/dashboard-panel.css','utf8');
const existing=readFileSync('scripts/booking-dashboard-p24-contract.test.cjs','utf8');

assert.ok(view.includes('db-room-status-grid w-full min-w-[780px]'), 'Full-width table remains horizontally scrollable on small screens');
assert.ok(view.includes('data-few-rooms={statusKamarBaris.length <= 4}'), 'Only short room lists expand vertically');
assert.ok(css.includes('.db-room-status-grid[data-few-rooms="true"]'), 'Room rows fill short-list panel');
assert.ok(css.includes('height: 100%;'), 'Expand short room list through remaining height');
assert.ok(css.includes('.db-room-status-grid :is(th, td)'), 'Uniform middle/center table alignment');
assert.ok(css.includes('vertical-align: middle;'), 'Cell labels are centered vertically');
assert.ok(view.includes('db-room-trx-link'), 'Transaction number has dedicated typography');
assert.ok(view.includes('max-w-full whitespace-nowrap'), 'Do not split transaction number into multiple lines');
assert.ok(view.includes('db-booking-checkin-action text-terisi-foreground'), 'Booking action retains blue/green status cue');
assert.ok(css.includes('.db-booking-checkin-action:hover:not(:disabled)'), 'Hover movement only on enabled actions');
assert.ok(css.includes('translateY(-2px) scale(1.08)'), 'Visible but restrained hover effect');
assert.ok(css.includes('.db-booking-checkin-action:disabled'), 'Disabled state does not animate');
assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'), 'Respect reduced-motion accessibility');
assert.ok(view.includes('room.status !== "ready"'), 'DIRTY and CLEANING remain blocked');
assert.ok(existing.includes('openCheckIn(booking.id)'), 'Reuse secured Booking flow');
assert.ok(view.includes('className="sticky top-0 z-10'), 'Sticky header preserved');
assert.ok(view.includes('aria-label="Indikator status kamar" className="mt-auto'), 'Status chips remain outside the scrolling table');
assert.ok(css.includes('overflow-y: auto;'), 'Many rooms retain internal scroll');
assert.ok(!view.includes('rowSpan={'), 'No unstable row merges introduced');
console.log('PASS: proportional Status Kamar, active Check-in hover, room readiness and long-list scroll');
