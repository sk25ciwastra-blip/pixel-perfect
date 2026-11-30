// UI-only regression contract for Owner's desktop whitespace finding.
// No Supabase, no financial action, no mutable operational data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dashboard = readFileSync(new URL('../src/routes/index.tsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/components/dashboard-stay-kpis.css', import.meta.url), 'utf8');
const queue = readFileSync(new URL('../src/components/reservation-offer-queue.tsx', import.meta.url), 'utf8');

const first = dashboard.indexOf('{/* KPI + Aksi Cepat */}');
const last = dashboard.indexOf('{/* Tabel kamar (kiri)', first);
assert.ok(first >= 0 && last > first, 'Dashboard top KPI grid must exist');
const section = dashboard.slice(first, last);
assert.ok(section.includes("canQuote ? 'db-top-kpi-desktop'"), 'Only full-operations layout gets desktop 4-column treatment');
assert.ok(!section.includes("xl:grid-cols-[minmax(300px,1fr)_minmax(0,2fr)]"), 'Remove old 1+2 split that left a blank cell');
assert.equal((section.match(/<OfferQueue compact/g) ?? []).length, 1, 'Do not duplicate reservation state, reads or dialog');
assert.equal((section.match(/className="db-mini-action panel-mewah"/g) ?? []).length, 1);
assert.equal((section.match(/className="db-stay-activity panel-mewah"/g) ?? []).length, 1);
assert.equal((section.match(/<KartuKpi item=\{statistik\[0\]!\}/g) ?? []).length, 1);
assert.ok(section.indexOf('<OfferQueue compact') < section.indexOf('className="db-mini-action panel-mewah"'));
assert.ok(section.indexOf('className="db-mini-action panel-mewah"') < section.indexOf('className="db-stay-activity panel-mewah"'));
assert.ok(section.indexOf('className="db-stay-activity panel-mewah"') < section.indexOf('className="db-occupancy-card"'));
assert.ok(queue.includes('aria-haspopup="dialog"') && queue.includes('onClick={openList}'), 'Reservation queue remains clickable');

const desktop = styles.slice(styles.indexOf('/* Desktop-only grid correction'));
assert.ok(styles.includes('grid-template-areas: "small activity" "occupancy occupancy";'), 'Keep exact existing phone grid');
assert.ok(desktop.includes('@media (min-width: 1280px)'), 'Apply 4-column override only on desktop');
assert.ok(desktop.includes('grid-template-columns: repeat(4, minmax(0, 1fr))'), 'Four equal columns');
assert.ok(desktop.includes('display: contents'), 'Promote cards to parent grid without React duplicate mounts');
assert.ok(desktop.includes('grid-column: 1 / -1'), 'Occupancy spans entire next row');
assert.ok(desktop.includes('.db-top-kpi-desktop .db-quick-action'), 'Quick-action buttons remain legible in narrow desktop columns');
assert.ok(desktop.includes('min-height: 200px'), 'First-row cards receive a common height');
assert.ok(!desktop.includes('display: none'), 'No hidden KPI content on desktop');

console.log('PASS: four-card desktop KPI row, full-width occupancy and unchanged mobile queue/layout');
