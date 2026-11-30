// Read-only contract and numeric tests. Does not touch Supabase or operational data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const raw = readFileSync(new URL('../src/lib/dashboard-stay-activity.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(raw, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const helper = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(compiled));
const { wibDayBounds, countNewStaysToday, stayActivityTotals } = helper;

const bounds = wibDayBounds('2026-11-30T16:59:59.000Z');
assert.equal(bounds.key, '2026-11-30');
assert.equal(bounds.startIso, '2026-11-29T17:00:00.000Z');
assert.equal(bounds.endIso, '2026-11-30T17:00:00.000Z');
assert.equal(wibDayBounds('2026-11-30T17:00:00.000Z').key, '2026-12-01');

assert.equal(countNewStaysToday([
  { id: 'new-1', started_at: '2026-11-29T17:00:00Z' },
  { id: 'new-1', started_at: '2026-11-29T17:00:00Z' }, // duplicate listing
  { id: 'new-2', started_at: '2026-11-30T16:59:59Z' },
  { id: 'old', started_at: '2026-11-29T16:59:59Z' },
  { id: 'tomorrow', started_at: '2026-11-30T17:00:00Z' },
  { id: 'booking', started_at: null },
  { id: 'demo', started_at: '2026-11-30T00:00:00Z', demo_archived_at: '2026-11-30T00:01:00Z' },
], bounds), 2);

// One room extended three times = 3 rental events, not one unique room.
assert.deepEqual(stayActivityTotals(2, 3), { newStays: 2, extendEvents: 3, total: 5 });
assert.throws(() => stayActivityTotals(1, -1));

const dashboard = readFileSync(new URL('../src/routes/index.tsx', import.meta.url), 'utf8');
const queue = readFileSync(new URL('../src/components/reservation-offer-queue.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/components/dashboard-stay-kpis.css', import.meta.url), 'utf8');
assert.ok(dashboard.includes(".from('finance_charge_events')"));
assert.ok(dashboard.includes(".eq('kind', 'extend')"));
assert.ok(dashboard.includes(".select('id', { head: true, count: 'exact' })"));
assert.ok(dashboard.includes('canReadFullActivity'), 'Do not falsely present restricted/partial row counts as property-wide');
assert.ok(dashboard.includes('refetchInterval: 20_000'));
assert.ok(dashboard.includes('countNewStaysToday(transaksi, hariAktivitas)'));
assert.ok(dashboard.includes('statistikAktivitas?.extendEvents'));
assert.ok(dashboard.includes('statistikAktivitas?.newStays'));
assert.ok(dashboard.includes('db-stay-mini-stack'));
assert.ok(dashboard.includes('db-occupancy-card'));
assert.ok(dashboard.includes('<OfferQueue compact'));
assert.ok(queue.includes('compact?: boolean') && queue.includes('db-reservation-count'));
assert.ok(css.includes('grid-template-areas: "small activity" "occupancy occupancy"'));
console.log('PASS: WIB day window, new rentals, per-event Extend, fail-closed full totals, compact responsive KPI');
