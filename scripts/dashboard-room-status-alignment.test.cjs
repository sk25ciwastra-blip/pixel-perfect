const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const page = fs.readFileSync(path.join(__dirname, '../src/routes/index.tsx'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../src/components/dashboard-panel.css'), 'utf8');
const table = page.slice(page.indexOf('statusKamarBaris.map'), page.indexOf('</tbody>', page.indexOf('statusKamarBaris.map')));
assert(table.length > 5000, 'Dashboard status table must be found');
const tdFor = marker => {
  const index = table.indexOf(marker);
  assert(index >= 0, 'Missing table component: ' + marker);
  const start = table.lastIndexOf('<td ', index);
  const end = table.indexOf('</td>', index);
  assert(start >= 0 && end > index);
  return table.slice(start, end + 5);
};

test('dates beneath CI/CO hours are centered without changing the source of time', () => {
  const timeRule = css.match(/\.db-room-status-table \.db-room-status-grid \.db-room-time-cell \{([^}]+)\}/)?.[1] ?? '';
  assert.match(timeRule, /width:\s*100%/);
  assert.match(timeRule, /align-items:\s*center/);
  assert.match(timeRule, /text-align:\s*center/);
  assert.equal((table.match(/className="db-room-time-date"/g) ?? []).length, 2);
  assert.match(table, /terisi \? item\?\.started_at : item\?\.scheduled_check_in/);
  assert.match(table, /terisi \? item\?\.ends_at : item\?\.scheduled_check_out/);
});

test('Booking and room state labels appear beneath the timer, never beneath package', () => {
  const packageCell = tdFor('kodePaket(packageItem?.name)');
  const timerCell = tdFor('formatTimerKamar(batasTimer ?? null, sekarang)');
  assert.doesNotMatch(packageCell, /BOOKING|db-room-next-booking|db-room-booking-label|Clock3/);
  assert.match(timerCell, /db-room-timer-cell/);
  assert.match(timerCell, /data-state=\{avsState\}/);
  assert.match(timerCell, /className="db-room-timer-label"/);
  assert.match(timerCell, /labelTimerStatus/);
  const wanted = {
    occupied:'TERISI', booking:'BOOKING', grace:'TOLERANSI',
    overtime:'OVERTIME', late:'TERLAMBAT', expired:'KEDALUWARSA',
  };
  for (const [state,label] of Object.entries(wanted)) {
    assert.match(table, new RegExp(state+': "'+label+'"'));
    assert.match(css, new RegExp('data-state="'+state+'"\\] \\.db-room-timer-label'));
  }
  assert.match(css, /\.db-room-timer-cell \{[^}]*align-items:\s*center/);
});

test('follow-up clock is beside room number and only shown for upcoming Booking', () => {
  const numberCell = tdFor('db-room-number font-bold tabular-nums');
  assert.match(numberCell, /db-room-number-wrap/);
  assert.match(numberCell, /\{bookingBerikutnya && \(/);
  assert.match(numberCell, /db-room-followup-booking/);
  assert.match(numberCell, /Clock3/);
  assert.match(numberCell, /tanggalWaktuKamarWib\(bookingBerikutnya\.scheduled_check_in/);
  assert.doesNotMatch(table, /db-room-next-booking|db-room-booking-label/);
  assert.match(css, /\.db-room-followup-booking \{[^}]*border-radius:\s*50%/);
});

test('existing Booking/Checkout actions and AVS values are retained', () => {
  assert.match(table, /roomAvsPresentation\(/);
  assert.match(table, /bookingCheckInReason/);
  assert.match(table, /bookingTransferReason/);
  assert.match(table, /checkoutDisabled/);
  assert.match(table, /room\.status !== "ready"/);
  assert.match(table, /formatTimerKamar\(batasTimer \?\? null, sekarang\)/);
});
