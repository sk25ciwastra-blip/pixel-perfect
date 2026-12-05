const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const page = fs.readFileSync(path.join(__dirname, '../src/routes/index.tsx'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../src/components/dashboard-panel.css'), 'utf8');
const start = page.indexOf('statusKamarBaris.map');
const table = page.slice(start, page.indexOf('</tbody>', start));
assert(table.length > 5000, 'Dashboard status table must be found');

const tdFor = marker => {
  const index = table.indexOf(marker);
  assert(index >= 0, 'Missing cell: ' + marker);
  const start = table.lastIndexOf('<td ', index);
  const end = table.indexOf('</td>', index);
  assert(start >= 0 && end > index);
  return table.slice(start, end + 5);
};
const declaration = selector => {
  const i = css.indexOf(selector + ' {');
  assert(i >= 0, 'Missing CSS selector: ' + selector);
  const end = css.indexOf('}', i);
  return css.slice(i + selector.length + 2, end);
};
const scope = '.db-room-status-table .db-room-status-grid ';

test('CI and CO dates remain centered and tied to authoritative WIB timestamps', () => {
  const rule = declaration(scope + '.db-room-time-cell');
  assert.match(rule, /width:\s*100%/);
  assert.match(rule, /align-items:\s*center/);
  assert.match(rule, /text-align:\s*center/);
  assert.equal((table.match(/className="db-room-time-date"/g) ?? []).length, 2);
  assert.match(table, /terisi \? item\?\.started_at : item\?\.scheduled_check_in/);
  assert.match(table, /terisi \? item\?\.ends_at : item\?\.scheduled_check_out/);
});

test('state labels are dark and as small as CI/CO dates, while timer keeps AVS colors', () => {
  const packageCell = tdFor('kodePaket(packageItem?.name)');
  const timerCell = tdFor('formatTimerKamar(batasTimer ?? null, sekarang)');
  assert.doesNotMatch(packageCell, /BOOKING|db-room-next-booking|db-room-booking-label|Clock3/);
  assert.match(timerCell, /db-room-timer-cell/);
  assert.match(timerCell, /data-state=\{avsState\}/);
  assert.match(timerCell, /className="db-room-timer-label"/);
  assert.match(timerCell, /labelTimerStatus/);
  const labels = {
    occupied: 'Terisi', booking: 'Booking', grace: 'Toleransi',
    overtime: 'Overtime', late: 'Terlambat', expired: 'Kedaluwarsa',
  };
  for (const [state, label] of Object.entries(labels))
    assert.match(table, new RegExp(state + ': "' + label + '"'));
  const date = declaration(scope + '.db-room-time-date');
  const caption = declaration(scope + '.db-room-timer-label');
  assert.match(date, /font-size:\s*10px/);
  assert.match(caption, /font-size:\s*10px/);
  assert.match(caption, /font-weight:\s*650/);
  assert.match(caption, /color:\s*color-mix\(in oklab, var\(--premium-muted, #6b6254\) 75%, #15120e 25%\)/);
  assert.match(date, /color:\s*var\(--premium-muted, #6b6254\)/);
  assert.match(caption, /letter-spacing:\s*0/);
  assert.doesNotMatch(css, /db-room-timer-cell\[data-state="[^"]+"\] \.db-room-timer-label/);
  assert.match(css, /\.db-room-timer-occupied \{\s*color:\s*var\(--premium-success\)/);
  assert.match(css, /\.db-room-timer-booking \{\s*color:\s*var\(--premium-info\)/);
});

test('black open circular booking arrow surrounds number without shifting column alignment', () => {
  const cell = tdFor('db-room-number font-bold tabular-nums');
  assert.match(cell, /db-room-number-wrap/);
  assert.match(cell, /\{bookingBerikutnya && \(/);
  assert.match(cell, /db-room-followup-booking/);
  assert.match(cell, /<svg viewBox="0 0 44 44"/);
  assert.match(cell, /<path d="M35 9A18 18 0 1 0 37 27\.5"/);
  assert.match(cell, /<path d="M35\.5 30L39\.5 32\.8L36 37"/);
  assert.match(cell, /tanggalWaktuKamarWib\(bookingBerikutnya\.scheduled_check_in/);
  const wrap = declaration(scope + '.db-room-number-wrap');
  const number = declaration(scope + '.db-room-number');
  const icon = declaration(scope + '.db-room-followup-booking');
  assert.match(wrap, /position:\s*relative/);
  assert.match(wrap, /display:\s*flex/);
  assert.match(wrap, /justify-content:\s*center/);
  assert.match(number, /z-index:\s*1/);
  assert.match(icon, /position:\s*absolute/);
  assert.match(icon, /width:\s*32px/);
  assert.match(icon, /height:\s*32px/);
  const wrapHeight = /min-height:\s*28px/;
  assert.match(wrap, wrapHeight);
  const svgStyle = declaration(scope + '.db-room-followup-booking svg');
  assert.match(svgStyle, /width:\s*32px/);
  assert.match(svgStyle, /height:\s*32px/);
  assert.match(cell, /strokeWidth="2\.5"/);
  // More interior space without increasing the row height (28px).
  assert.match(wrap, /min-height:\s*28px/);
  assert.match(icon, /position:\s*absolute/);
  assert.match(icon, /color:\s*#111111/);
  assert.doesNotMatch(icon, /background:\s*#2879bb/);
  assert.doesNotMatch(table, /db-room-next-booking|db-room-booking-label/);
});

test('Booking, check-in, checkout, and AVS decisions are not modified', () => {
  assert.match(table, /roomAvsPresentation\(/);
  assert.match(table, /bookingCheckInReason/);
  assert.match(table, /bookingTransferReason/);
  assert.match(table, /checkoutDisabled/);
  assert.match(table, /room\.status !== "ready"/);
  assert.match(table, /formatTimerKamar\(batasTimer \?\? null, sekarang\)/);
});
