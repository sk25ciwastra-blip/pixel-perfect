const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const file = path.join(__dirname, '../src/lib/room-status-time.ts');
const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const context = { exports: {}, require };
vm.runInNewContext(source, context);
const { formatTimerKamar, tanggalRingkasKamarWib, tanggalWaktuKamarWib, labelCheckoutKamar } = context.exports;

const bookedCi = '2026-12-05T13:00:00+00:00';
const bookedCo = '2026-12-06T13:00:00+00:00';
const actualCi = '2026-12-05T15:34:21.662626+00:00';
const actualCo = '2026-12-06T15:34:21.662626+00:00';

test('P24 checkout uses the stored actual deadline: time left is positive', () => {
  const viewedAt = Date.parse('2026-12-05T15:46:21.662+00:00');
  assert.equal(formatTimerKamar(actualCo, viewedAt), '23:48:00');
  assert.equal(formatTimerKamar(actualCo, Date.parse(actualCo)), '00:00:00');
  assert.equal(formatTimerKamar(actualCo, Date.parse(actualCo) + 10 * 60_000), '+00:10:00');
  assert.equal(formatTimerKamar(actualCo, Date.parse(actualCo) + 25 * 3600_000), '+25:00:00');
});

test('P24 overnight dates are distinct in WIB despite identical clock hours', () => {
  assert.equal(tanggalRingkasKamarWib(actualCi), '5 Des');
  assert.equal(tanggalRingkasKamarWib(actualCo), '6 Des');
  assert.match(tanggalWaktuKamarWib(actualCo), /6 Des 2026.*22[.:]34.*WIB/);
  assert.match(labelCheckoutKamar(actualCo, bookedCo, true), /Jadwal awal Booking/);
  assert.match(labelCheckoutKamar(actualCo, bookedCo, true), /20[.:]00/);
  assert.match(labelCheckoutKamar(actualCo, bookedCo, true), /22[.:]34/);
  assert.match(labelCheckoutKamar(null, bookedCo, false), /Batas Check-out Booking/);
});

test('other stays, missing timestamps and invalid values remain safe', () => {
  assert.equal(formatTimerKamar(null, Date.now()), '—');
  assert.equal(formatTimerKamar('not-a-date', Date.now()), '—');
  assert.equal(formatTimerKamar(actualCo, NaN), '—');
  assert.equal(tanggalRingkasKamarWib('invalid'), '—');
  assert.doesNotMatch(labelCheckoutKamar(actualCo, actualCo, true), /Jadwal awal/);
  assert.notEqual(formatTimerKamar(bookedCo, Date.parse(bookedCi)), '—');
});

test('dashboard uses official timestamps, without modifying payment or booking scheduling', () => {
  const dashboard = fs.readFileSync(path.join(__dirname, '../src/routes/index.tsx'), 'utf8');
  assert.match(dashboard, /formatTimerKamar\(batasTimer \?\? null, sekarang\)/);
  assert.match(dashboard, /tanggalRingkasKamarWib\(terisi \? item\?\.ends_at : item\?\.scheduled_check_out\)/);
  assert.match(dashboard, /labelCheckoutKamar\(item\?\.ends_at, item\?\.scheduled_check_out, Boolean\(terisi\)\)/);
  assert.match(dashboard, /item\?\.ends_at : item\?\.scheduled_check_out/);
});
