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

test('follow-up Booking uses a centered blue circle with clearance from digits', () => {
  const cell = tdFor('db-room-number-wrap');
  assert.match(cell, /\{bookingBerikutnya \? \(/);
  assert.match(cell, /className="db-room-followup-badge"/);
  assert.match(cell, /Kamar \$\{room\.room_number\} memiliki Booking lanjutan/);
  assert.match(cell, /tanggalWaktuKamarWib\(bookingBerikutnya\.scheduled_check_in/);
  assert.match(cell, /\) : \(\s*<span className="db-room-number font-bold tabular-nums"/);
  assert.doesNotMatch(cell, /<svg|<path|db-room-followup-ring|db-room-followup-number/);

  const wrap = declaration(scope + '.db-room-number-wrap');
  const number = declaration(scope + '.db-room-number');
  const badge = declaration(scope + '.db-room-followup-badge');
  assert.match(wrap, /min-height:\s*28px/);
  assert.match(wrap, /justify-content:\s*center/);
  assert.match(badge, /display:\s*inline-flex/);
  assert.match(badge, /align-items:\s*center/);
  assert.match(badge, /justify-content:\s*center/);
  assert.match(badge, /width:\s*28px/);
  assert.match(badge, /height:\s*28px/);
  assert.match(badge, /box-sizing:\s*border-box/);
  assert.match(badge, /position:\s*relative/);
  assert.match(badge, /color:\s*var\(--premium-ink\)/);
  assert.doesNotMatch(badge, /border:\s*2px/);
  const outline = declaration(scope + '.db-room-followup-badge::before');
  assert.match(outline, /width:\s*34px/);
  assert.match(outline, /height:\s*34px/);
  assert.match(outline, /border:\s*2px solid var\(--v0-info, #2879bb\)/);
  assert.match(outline, /top:\s*50%/);
  assert.match(outline, /left:\s*50%/);
  assert.match(outline, /transform:\s*translate\(-50%, -50%\)/);
  assert.match(outline, /border-radius:\s*50%/);
  assert.match(outline, /pointer-events:\s*none/);
  assert.match(number, /line-height:\s*1/);
  assert.doesNotMatch(css, /db-room-followup-ring|db-room-followup-number/);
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

test('Persiapan badge is removed, while housekeeping readiness count remains functional', () => {
  const start = page.indexOf('const indikatorStatus = [');
  const end = page.indexOf('];', start);
  assert(start >= 0 && end > start, 'Indicator list must exist');
  const list = page.slice(start, end);
  assert.doesNotMatch(list, /label:\s*"Persiapan"/);
  assert.match(list, /label:\s*"Terisi"/);
  assert.match(list, /label:\s*"Booking"/);
  assert.match(page, /persiapan:\s*kamarAktif\.filter\(\(room\) => room\.status === "dirty" \|\| room\.status === "cleaning"\)/);
  assert.match(page, /indikator\.persiapan > 0/);
  assert.match(page, /dipantau melalui Housekeeping/);
});

test('five real-time indicators live in Status Kamar header, not below the table', () => {
  const panelStart = page.indexOf('<section className="panel-mewah db-panel-operasional db-room-status-panel');
  const panelEnd = page.indexOf('{/* Transaksi terbaru */}', panelStart);
  assert(panelStart >= 0 && panelEnd > panelStart, 'Status Kamar panel must exist');
  const panel = page.slice(panelStart, panelEnd);
  const firstTable = panel.indexOf('className="db-room-status-table');
  const chips = panel.indexOf('aria-label="Indikator status kamar"');
  assert(chips > 0 && chips < firstTable, 'Indicators must be in the header before the table');
  assert.equal((panel.match(/aria-label="Indikator status kamar"/g) ?? []).length, 1);
  assert.equal((panel.match(/indikatorStatus\.map\(\(status\) =>/g) ?? []).length, 1);
  assert.match(panel, /db-room-status-indicators[^"]*flex-wrap/);
  assert.match(panel, /sm:ml-auto sm:justify-end/);
  assert.doesNotMatch(panel, /Lihat semua/);
  assert.doesNotMatch(panel, /to="\/kamar" search=\{\{ bagian: "terisi" \}\}/);
  const list = page.slice(page.indexOf('const indikatorStatus = ['), page.indexOf('];', page.indexOf('const indikatorStatus = [')));
  for (const label of ['Terisi', 'Booking', 'Terlambat', 'Toleransi', 'Overtime'])
    assert.match(list, new RegExp('label: "' + label + '"'));
  assert.doesNotMatch(list, /Persiapan/);
});

test('compact operational footer is inline, white-icon and preserves warm white table space', () => {
  const panel = page.slice(
    page.indexOf('<section className="panel-mewah db-panel-operasional db-room-status-panel'),
    page.indexOf('{/* Transaksi terbaru */}'),
  );
  const noteIndex = panel.indexOf('className="db-room-operational-note');
  assert(noteIndex > panel.indexOf('</table>'), 'Note must be below the table');
  const footer = panel.slice(noteIndex, noteIndex + 940);
  assert.match(footer, /role="note" aria-label="Informasi Operasional"/);
  assert.match(footer, /className="db-room-operational-note mt-auto flex min-w-0 items-center gap-1\.5 px-4 pb-2 pt-1"/);
  assert.match(footer, /<Info className="db-room-operational-note-icon size-3\.5 shrink-0 text-white" strokeWidth=\{2\.4\}/);
  assert.match(footer, /db-room-operational-note-heading shrink-0">Informasi Operasional<\/span>/);
  assert.match(footer, /db-room-operational-colon shrink-0" aria-hidden="true">:<\/span>/);
  assert.match(footer, /className="db-room-operational-note-text min-w-0 text-\[11px\] italic leading-snug"/);
  assert.match(footer, /Booking ditampilkan mulai 24 jam sebelum jadwal check-in/);
  assert.match(footer, /Masa toleransi check-out berlaku selama 15 menit\./);
  assert.doesNotMatch(footer, /Check-in hanya dapat dilakukan/);
  assert.equal((footer.match(/db-room-note-separator/g) ?? []).length, 1);
  assert.match(footer, /> \/ <\/span>/);
  const styleStart = css.indexOf('.db-room-operational-note {');
  const style = css.slice(styleStart, css.indexOf('}', styleStart) + 1);
  assert.doesNotMatch(style, /margin-inline|border-top|^\s*height:\s*[0-9]+/m);
  assert.match(style, /flex-shrink:\s*0/);
  assert.match(css, /\.db-room-operational-note-icon \{[\s\S]*?stroke:\s*#fff/);
  assert.match(css, /\.db-room-status-indicators \{[\s\S]*?row-gap:\s*6px/);
  assert.match(css, /\.db-room-operational-note-heading \{[\s\S]*?white-space:\s*nowrap/);
});
