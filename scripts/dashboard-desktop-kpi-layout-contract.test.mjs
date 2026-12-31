// UI-only source contract aligned with the Owner-approved 31 Dec baseline.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const dashboard = read('src/routes/index.tsx');
const styles = read('src/components/dashboard-stay-kpis.css');
const queue = read('src/components/reservation-offer-queue.tsx');
const first = dashboard.indexOf('{/* KPI + Aksi Cepat */}');
const last = dashboard.indexOf('{/* Tabel kamar (kiri)', first);
assert.ok(first >= 0 && last > first);
const section = dashboard.slice(first,last);
assert.ok(section.includes("canQuote ? 'db-top-kpi-desktop'"));
assert.equal((section.match(/<DashboardFnbSummary \/>/g) ?? []).length,1);
assert.equal((section.match(/<OfferQueue compact/g) ?? []).length,1);
assert.match(section,/canChangeFnbStock\(peran,posisiKode,training.is_training\) \? <DashboardFnbSummary \/> : <OfferQueue compact/);
assert.ok(!section.includes('db-mini-action panel-mewah'),'Removed legacy panel must not reappear');
for (const label of ['CHECK-IN','RESERVASI','EXPENSE','ORDER']) assert.ok(section.includes('judul="'+label+'"'));
assert.match(section,/setModal\("order"\)/);
assert.equal((section.match(/className="db-stay-activity panel-mewah"/g) ?? []).length,1);
assert.equal((section.match(/className="db-occupancy-card"/g) ?? []).length,1);
assert.match(section,/statistik.map\(\(item\) => <KartuKpi/);
assert.ok(queue.includes('aria-haspopup="dialog"') && queue.includes('onClick={openList}'));
const desktop = styles.slice(styles.indexOf('/* Desktop-only grid correction'));
assert.ok(styles.includes('grid-template-areas: "small activity" "occupancy occupancy";'));
assert.ok(desktop.includes('@media (min-width: 1280px)'));
assert.ok(desktop.includes('grid-template-columns: minmax(0, 1.4fr) minmax(0, 1.25fr) repeat(2, minmax(0, 1fr))'));
assert.ok(desktop.includes('display: contents'));
assert.match(desktop,/\.db-top-kpi-desktop \.db-occupancy-card \{ grid-area: 1 \/ 3;/);
assert.match(desktop,/\.db-top-kpi-desktop \.db-stay-activity \{ grid-area: 1 \/ 4;/);
assert.ok(desktop.includes('.db-top-kpi-desktop .db-quick-action'));
assert.ok(desktop.includes('min-height: 156px'));
assert.ok(!desktop.includes('display: none'));

// Day/night mode must remain a local visual preference, not an auth/finance rule.
const mode = read('src/components/mode-tampilan.tsx');
const css = read('src/components/mode-tampilan.css');
const root = read('src/routes/__root.tsx');
const header = read('src/components/adaptive-header.tsx');
const settings = read('src/routes/pengaturan.tsx');
const latar = read('src/components/latar-header.tsx');
assert.ok(mode.includes("const kunci = 'b25-mode-tampilan'"));
assert.ok(mode.includes("localStorage.setItem(kunci, next)"));
assert.ok(mode.includes("pathname === '/auth' || pathname === '/reset-password' || pathname.startsWith('/pesan-dapur')"));
assert.ok(mode.includes("dikecualikan ? 'malam' : mode"));
assert.match(root,/<ModeTampilanProvider>.*<\/ModeTampilanProvider>/);
assert.ok(settings.includes('<PemilihModeTampilan />'));
assert.ok(dashboard.includes('<PintasanModeTampilan />'));
assert.ok(header.includes('<PintasanModeTampilan ringkas />'));
assert.ok(dashboard.includes('panorama-kota-pagi-cerah.webp.asset.json'));
assert.ok(dashboard.includes("modeTampilan === 'pagi' ? panoramaPagi.url : panorama.url"));
assert.ok(latar.includes("mode === 'pagi' ? fotoPagi[latar.tema] ?? latar.gambar : latar.gambar"));
assert.ok(read('src/styles.css').includes('@import "./components/mode-tampilan.css"'));
assert.ok(css.includes(':root[data-mode-tampilan="pagi"] .db-dashboard-root .panel-mewah'));
assert.ok(css.includes(':root[data-mode-tampilan="pagi"] *::-webkit-scrollbar-thumb'));
assert.ok(css.includes('--mode-scroll-thumb: oklch(0.6 0.135 240)'));
assert.ok(css.includes('scrollbar-color: var(--mode-scroll-thumb) transparent !important'));
assert.ok(css.includes('scrollbar-color: var(--mode-scroll-thumb) var(--premium-paper) !important'));
assert.ok(css.includes('background: var(--mode-scroll-thumb) !important'));
assert.ok(css.includes('[data-orientation][data-state] > .rounded-full.bg-border'));
assert.ok(css.includes('--warna-transfer: oklch(0.76 0.115 82)'));
const scopedAccents = css.slice(css.indexOf('/* Operational accents that formerly'));
for (const selector of [
  '.tabel-krem', '.b25-select-option[data-state="checked"]',
  '.b25-date-calendar .rdp-selected .rdp-day_button', '.bk-card-number .tx-trx-link',
  '.tx-search > button[type="submit"]', '.fnb-stage-card[aria-pressed=true]',
  '.mk-room-number', '.owner-accounts-channel button[aria-pressed=true]',
  '.kf-closing-pending-review', '.kf-allocation-input:focus-within',
]) assert.ok(scopedAccents.includes(selector), 'Missing audited accent: ' + selector);
const selectors = scopedAccents.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map(rule => rule.split('{')[0].trim()).filter(Boolean);
for (const selector of selectors) assert.ok(selector.startsWith(':root[data-mode-tampilan="pagi"]'), 'Unscoped style: ' + selector);
assert.ok(!scopedAccents.includes('.mk-condition-'));
assert.ok(!scopedAccents.includes('.tx-payments-'));
assert.ok(!scopedAccents.includes('.bk-action-transfer'));
assert.ok(!scopedAccents.includes('[data-provider='));
assert.ok(!scopedAccents.includes('.fnb-guest'));

assert.ok(css.includes('.db-panorama-top-shade { opacity:0; }'));
assert.ok(css.includes('hue-rotate(155deg) saturate(1.25)'));
console.log('PASS: approved desktop/mobile KPI structure, F&B access, day/night mode, local selection, panorama and scroll styling');
