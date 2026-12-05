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

test('room number and Booking ring share one geometric center without increasing row height', () => {
  const cell = tdFor('db-room-number-wrap');
  assert.match(cell, /\{bookingBerikutnya \? \(/);
  assert.match(cell, /className="db-room-followup-badge"/);
  assert.match(cell, /className="db-room-followup-ring"/);
  assert.match(cell, /className="db-room-number db-room-followup-number font-bold tabular-nums"/);
  assert.match(cell, /Kamar \$\{room\.room_number\} memiliki Booking lanjutan/);
  assert.match(cell, /tanggalWaktuKamarWib\(bookingBerikutnya\.scheduled_check_in/);
  assert.match(cell, /\) : \(\s*<span className="db-room-number font-bold tabular-nums"/);
  assert.doesNotMatch(cell, /db-room-followup-booking/);

  const wrap = declaration(scope + '.db-room-number-wrap');
  const num = declaration(scope + '.db-room-number');
  const badge = declaration(scope + '.db-room-followup-badge');
  const ring = declaration(scope + '.db-room-followup-ring');
  const followNum = declaration(scope + '.db-room-followup-number');
  assert.match(wrap, /min-height:\s*28px/);
  assert.match(wrap, /justify-content:\s*center/);
  assert.match(badge, /display:\s*grid/);
  assert.match(badge, /place-items:\s*center/);
  assert.match(badge, /height:\s*28px/);
  assert.match(badge, /width:\s*32px/);
  assert.match(ring, /position:\s*absolute/);
  assert.match(ring, /top:\s*50%/);
  assert.match(ring, /left:\s*50%/);
  assert.match(ring, /transform:\s*translate\(-50%, -50%\)/);
  assert.match(ring, /width:\s*32px/);
  assert.match(ring, /height:\s*32px/);
  assert.match(followNum, /grid-area:\s*1 \/ 1/);
  assert.match(followNum, /text-align:\s*center/);
  assert.match(num, /z-index:\s*1/);
  // SVG circle is mathematically centered at (22,22) inside the 44x44 viewBox.
  assert.match(cell, /<svg className="db-room-followup-ring" viewBox="0 0 44 44"/);
  assert.match(cell, /M34\.73 9\.27A18 18 0 1 0 34\.73 34\.73/);
  assert.match(cell, /M34\.5 31L38 36L32 39/);
  assert.match(cell, /strokeWidth="2\.5"/);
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
