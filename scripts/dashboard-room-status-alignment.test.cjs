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
    overtime: 'Overtime', late: 'Terlambat', expired: 'Perlu Tindakan',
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

test('following Booking marks only room-number cell top-right with small blue corner', () => {
  const cell = tdFor('db-room-number-wrap');
  assert.match(cell, /db-room-number-has-followup/);
  assert.match(cell, /bookingBerikutnya \? " db-room-number-has-followup" : ""/);
  assert.match(cell, /\{bookingBerikutnya \? \(/);
  assert.match(cell, /className="db-room-followup-badge"/);
  assert.match(cell, /Kamar \$\{room\.room_number\} memiliki Booking lanjutan/);
  assert.match(cell, /tanggalWaktuKamarWib\(bookingBerikutnya\.scheduled_check_in/);
  assert.doesNotMatch(cell, /<svg|<path|db-room-followup-ring|db-room-followup-number/);
  const wrap = declaration(scope + '.db-room-number-wrap');
  const badge = declaration(scope + '.db-room-followup-badge');
  const cornerCell = declaration(scope + 'tbody td.db-room-number-has-followup');
  const corner = declaration(scope + 'tbody td.db-room-number-has-followup::after');
  assert.match(wrap, /min-height:\s*28px/);
  assert.match(wrap, /justify-content:\s*center/);
  assert.match(badge, /display:\s*inline-flex/);
  assert.match(badge, /color:\s*var\(--premium-ink\)/);
  assert.doesNotMatch(badge, /border:|border-radius/);
  assert.match(cornerCell, /position:\s*relative/);
  assert.match(corner, /top:\s*0/);
  assert.match(corner, /right:\s*0/);
  assert.match(corner, /border-top:\s*13px solid var\(--v0-info, #2879bb\)/);
  assert.match(corner, /border-left:\s*13px solid transparent/);
  assert.match(corner, /pointer-events:\s*none/);
  assert.doesNotMatch(css, /db-room-followup-badge::before/);
});

test('Booking, check-in, checkout, and AVS decisions are not modified', () => {
  assert.match(table, /roomAvsPresentation\(/);
  assert.match(table, /bookingCheckInReason/);
  assert.match(table, /stayActionAllowed/);
  assert.ok(table.includes("disabled={!stayActionAllowed}"));
  assert.ok(table.includes("!training.is_training && !isCheckoutTraining"));
  assert.ok(page.includes('stayActionItem.status === "booking"'));
  assert.ok(page.includes("disabled={!stayActionItem.scheduled_check_out || Date.parse(stayActionItem.scheduled_check_out)<=sekarang}"));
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

test('gold info icon, title and slash centered vertically and horizontally with no extra prose', () => {
  const panel = page.slice(
    page.indexOf('<section className="panel-mewah db-panel-operasional db-room-status-panel'),
    page.indexOf('{/* Transaksi terbaru */}'),
  );
  const noteIndex = panel.indexOf('className="db-room-operational-note');
  assert(noteIndex > panel.indexOf('</table>'), 'Note stays beneath warm-white table');
  const footer = panel.slice(noteIndex, noteIndex + 1150);
  assert.match(footer, /role="note" aria-label="Informasi Operasional"/);
  assert.match(footer, /db-room-operational-note flex h-10 min-w-0 flex-wrap items-center justify-center/);
  assert.doesNotMatch(footer, /mt-auto/);
  assert.match(panel, /db-room-status-table mx-4 mb-0 min-h-0/);
  assert.doesNotMatch(panel, /db-room-status-table mx-4 mb-3 min-h-0/);
  assert.match(footer, /gap-x-1\.5 gap-y-0\.5 px-3 py-0 max-sm:h-auto max-sm:min-h-10 max-sm:py-1/);
  assert.match(footer, /className="db-room-operational-note-icon inline-flex size-5 shrink-0 items-center justify-center"/);
  assert.doesNotMatch(footer, /db-room-operational-note-icon[^"]*rounded-full/);
  assert.match(footer, /<Info className="size-4" strokeWidth=\{2\.2\}/);
  assert.match(footer, /db-room-operational-note-heading shrink-0">Informasi Operasional<\/span>/);
  assert.match(footer, /db-room-operational-colon shrink-0" aria-hidden="true">:<\/span>/);
  assert.match(footer, /className="db-room-operational-note-text min-w-0 text-\[11px\] italic leading-snug"/);
  assert.match(footer, /Booking ditampilkan mulai 24 jam sebelum jadwal check-in/);
  assert.match(footer, /Masa toleransi check-out berlaku selama 15 menit\./);
  assert.doesNotMatch(footer, /Check-in hanya dapat dilakukan/);
  assert.equal((footer.match(/db-room-note-separator/g) ?? []).length, 1);
  const noteCSS = declaration('.db-room-operational-note');
  const headingCSS = declaration('.db-room-operational-note-heading');
  const iconCSS = declaration('.db-room-operational-note-icon');
  const colonCSS = declaration('.db-room-operational-colon');
  const slashCSS = declaration('.db-room-note-separator');
  assert.match(noteCSS, /justify-content:\s*center/);
  assert.match(noteCSS, /align-items:\s*center/);
  assert.match(noteCSS, /min-height:\s*40px/);
  assert.match(noteCSS, /height:\s*40px/);
  assert.match(noteCSS, /padding-block:\s*0/);
  assert.match(noteCSS, /box-sizing:\s*border-box/);
  assert.doesNotMatch(noteCSS, /margin-inline|border-top/);
  assert.match(headingCSS, /linear-gradient\(180deg, var\(--gold-light\), var\(--gold\)\)/);
  assert.doesNotMatch(iconCSS, /border:|background:/);
  assert.match(iconCSS, /color:\s*var\(--gold-light\)/);
  assert.doesNotMatch(iconCSS, /#fff|white/);
  assert.match(declaration('.db-room-operational-note-icon svg'), /stroke:\s*currentColor/);
  assert.match(colonCSS, /color:\s*var\(--gold-light\)/);
  assert.match(slashCSS, /color:\s*var\(--gold-light\)/);
  assert.match(css, /\.db-room-status-indicators \{[\s\S]*?row-gap:\s*6px/);
});

test('Status Kamar subtitle explains live actions without repeating 24h booking guidance', () => {
  const match = page.match(/<h2 id="judul-status-kamar"[\s\S]*?<p className="db-analytics-matched-subtitle text-xs text-muted-foreground">([^<]+)<\/p>/);
  assert(match, 'Status Kamar subtitle must exist');
  assert.equal(match[1], 'Pantau check-in, check-out, dan sisa waktu kamar');
  assert.doesNotMatch(match[1], /24 jam|Booking mulai/);
  const note = page.slice(page.indexOf('db-room-operational-note flex h-10'), page.indexOf('{/* Transaksi terbaru */}'));
  assert.match(note, /Booking ditampilkan mulai 24 jam sebelum jadwal check-in/);
});
