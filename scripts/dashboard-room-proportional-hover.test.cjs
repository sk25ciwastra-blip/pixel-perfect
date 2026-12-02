// Source-only regression: presentation of Status Kamar, no DB writes.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const view=readFileSync('src/routes/index.tsx','utf8');
const css=readFileSync('src/components/dashboard-panel.css','utf8');
const existing=readFileSync('scripts/booking-dashboard-p24-contract.test.cjs','utf8');

assert.ok(view.includes('db-room-status-grid w-full min-w-[720px]'), 'Restore original compact table width while retaining horizontal scroll');
assert.ok(!view.includes('data-few-rooms={'), 'Never stretch a short room list to fill the panel');
assert.ok(css.includes('.db-room-status-table .db-room-status-grid {\n  height: auto;'), 'Table keeps natural content height');
assert.ok(!css.includes('.db-room-status-grid[data-few-rooms="true"]'), 'Remove forced full-height short-list rule');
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
assert.ok(!css.includes('min-height: 58px;'), 'No forced tall table rows');
assert.ok(view.includes('<col className="w-[44px]" />'), 'Keep a compact room-number column');
console.log('PASS: compact Status Kamar rows, centered content, active Check-in hover and long-list scroll');
