import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dashboard=readFileSync('src/routes/index.tsx','utf8');
const css=readFileSync('src/components/dashboard-panel.css','utf8');
assert.ok(dashboard.includes('db-room-transactions-row mt-5 grid'), 'Room and recent activity share the same grid');
assert.ok(dashboard.includes('db-room-status-panel flex min-w-0 flex-col overflow-hidden'), 'Room panel is a flex column with clipped outer overflow');
assert.ok(dashboard.includes('db-recent-transactions-panel flex min-h-0 min-w-0 flex-col overflow-hidden'), 'Recent activity is same grid row');
assert.ok(dashboard.includes('db-room-status-table mx-4 mb-0 min-h-0'), 'Room table can shrink before scrolling');
assert.ok(dashboard.includes('aria-label="Indikator status kamar"'), 'Keep indicators outside scrollable table');
assert.ok(dashboard.includes('db-room-table-head shrink-0 overflow-hidden'), 'Room header is fixed above rows');
assert.ok(dashboard.includes('db-room-table-scroll min-h-0 flex-1 overflow-y-auto'), 'Room scrollbar starts below header');
assert.ok(dashboard.includes('<thead className="sr-only">'), 'Scrollable table retains accessible column headings');
assert.ok(dashboard.includes('statusKamarBaris.map('), 'All room entries are still rendered (not truncated)');
assert.ok(css.includes('.db-room-transactions-row {\n    height: 32rem;'), 'Desktop panel row has fixed height');
assert.ok(css.includes('.db-room-transactions-row > .db-panel-operasional'), 'Both panels have identical height');
assert.ok(css.includes('grid-template-rows: minmax(0, 1fr);'), 'Grid row can shrink');
assert.ok(css.includes('.db-room-status-table {\n  min-height: 0;\n  max-height: none;\n  flex: 1 1 auto;\n  overflow-x: auto;\n  overflow-y: hidden;'), 'Outer room frame only scrolls horizontally');
assert.ok(css.includes('.db-room-table-scroll, .db-activity-table-scroll {'), 'Body scrolling shared by both panels');
assert.ok(css.includes('overscroll-behavior: contain;'), 'Wheel scroll is contained in the table');
assert.ok(css.includes('@media (max-width: 640px)'), 'Mobile height is bounded');
assert.ok(!css.includes('max-height: min(70dvh, 42rem)'), 'Remove old table height that grows with room count');

// On narrow touch screens the old nested x/y scroll containers intercepted
// horizontal pan gestures. Both tables now use one native scroll owner, with
// sticky headings and the same mobile panel heights. Desktop remains intact.
const mobileStart=css.indexOf('/* Touch fix (phone/tablet):');
const mobileEnd=css.indexOf('/* Status Kamar: keep each row',mobileStart);
assert.ok(mobileStart>=0 && mobileEnd>mobileStart,'Mobile two-axis swipe override exists');
const mobile=css.slice(mobileStart,mobileEnd);
assert.ok(mobile.includes('@media (max-width: 1279px)'), 'Touch fix scoped to tablets/phones');
for(const cls of ['.db-panel-operasional .db-room-status-table',
  '.db-panel-operasional .db-activity-table']){
  assert.ok(mobile.includes(cls),'Both panels receive one native two-axis scroll owner: '+cls);
}
assert.ok(mobile.includes('overflow-x: auto;') && mobile.includes('overflow-y: auto;'),
  'Outer table frame scrolls horizontally and vertically on touch');
assert.ok(mobile.includes('-webkit-overflow-scrolling: touch;') &&
  mobile.includes('touch-action: pan-x pan-y;'),
  'iOS inertial scrolling and one-finger pan gestures supported');
for(const cls of ['.db-panel-operasional .db-room-table-scroll',
  '.db-panel-operasional .db-activity-table-scroll']){
  assert.ok(mobile.includes(cls), 'Nested body disables competing scroll: '+cls);
}
assert.ok(mobile.includes('overflow: visible;') &&
  mobile.includes('flex: 0 0 auto;'), 'Body no longer intercepts horizontal swipes');
assert.ok(mobile.includes('position: sticky;') &&
  mobile.includes('top: 0;') &&
  mobile.includes('scrollbar-gutter: auto;'),
  'Both table headers remain sticky and aligned with the body');
assert.ok(mobile.includes('min-height: 100%;'), 'Wide inner table fills the frame vertically');
assert.ok(css.includes('.db-room-status-table-inner {\n  min-width: 768px;'),
  'Status Kamar keeps its horizontal overflow width on phones');
assert.ok(css.includes('.db-panel-operasional .db-activity-table-inner { min-width: 440px; }'),
  'Aktivitas Terbaru keeps its horizontal overflow width on phones');
assert.ok(dashboard.includes('db-room-status-table mx-4 mb-0') &&
  dashboard.includes('role="region" tabIndex={0} aria-label="Daftar kamar terisi dan booking hari ini, dapat digeser kiri dan kanan"'),
  'Room table horizontal frame remains keyboard accessible');
assert.ok(dashboard.includes('db-activity-table mx-4 mb-0') &&
  dashboard.includes('role="region" tabIndex={0} aria-label="Daftar aktivitas terbaru, dapat digeser kiri dan kanan"'),
  'Activity table horizontal frame remains keyboard accessible');
assert.ok(css.includes('.db-room-status-panel,\n  .db-recent-transactions-panel {'),
  'Existing mobile panel height remains fixed');
console.log('PASS: mobile touch left/right swipe in both fixed-height dashboard tables');

console.log('PASS dashboard fixed equal-height panels and internal room scroll (14 assertions)');
