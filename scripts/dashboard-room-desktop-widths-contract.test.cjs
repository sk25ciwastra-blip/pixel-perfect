// Static regression for the Owner-approved Status Kamar three-action width update.
// Read-only checks: no transaction, timetable, Housekeeping or finance code.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const view = readFileSync('src/routes/index.tsx', 'utf8');
const css = readFileSync('src/components/dashboard-panel.css', 'utf8');

const tableStart = view.indexOf('<table className="pemisah-kolom db-room-status-grid');
assert.ok(tableStart > -1, 'Status Kamar table must exist');
const colgroup = view.slice(view.indexOf('<colgroup>',tableStart),view.indexOf('</colgroup>',tableStart)+11);
const columns = [...colgroup.matchAll(/<col(?: className="([^"]*)")?\s*\/>/g)];
assert.equal(columns.length,10,'Ten original columns remain unchanged');
assert.equal(columns[3][1],undefined,'Nama Tamu retains its original fluid width outside desktop');
assert.deepEqual(columns.map(x=>x[1]??null),[
  'w-[38px]','w-[89px]','w-[62px]',null,'w-[126px]',
  'w-[66px]','w-[52px]','w-[52px]','w-[90px]','w-[92px]'
],'Mobile/tablet action column reserves 92px for three buttons without changing the other columns');

const anchor = '/* Desktop: reserve room for four compact action icons';
const start = css.indexOf(anchor);
assert.ok(start>=0,'Scoped desktop-only rules found');
const next = css.indexOf('.db-room-status-table .db-room-trx-link',start);
const changed = css.slice(start,next);
assert.match(changed,/\@media \(min-width: 1024px\)/,'Only desktop viewport applies column proportions');
const widths = [...changed.matchAll(/\.db-room-status-table \.db-room-status-grid colgroup > col:nth-child\((\d+)\) \{ width: (\d+)%; \}/g)]
  .map(x=>({index:Number(x[1]),percent:Number(x[2])}));
assert.deepEqual(widths.map(x=>x.index),[1,2,3,4,5,6,7,8,9,10],'Ten explicit desktop percentages in correct order');
assert.deepEqual(widths.map(x=>x.percent),[4,9,6,17,17,7,7,7,12,14]);
assert.equal(widths.reduce((total,x)=>total+x.percent,0),100,'Desktop widths exactly fit the table');
assert.ok(widths[3].percent < widths[4].percent+widths[8].percent+widths[9].percent,'Right side gets more space than guest');
assert.ok(!changed.includes('height:'),'Never increase row or panel height');
assert.ok(!changed.includes('font-size:'),'Never change mobile or desktop typography');
assert.ok(!changed.includes('padding:'),'Never change cell height or spacing');
assert.ok(view.includes('db-room-timer-\u0024{avsState}'),'Timer rendering unchanged');
assert.ok(view.includes('db-booking-transfer-action'),'Booking room-transfer action preserved');
assert.ok(view.includes('db-booking-checkin-action'),'Booking check-in action preserved');
assert.ok(view.includes('onClick={() => { if (item) void checkOut(item.id); }}'),'Check-out action preserved');
assert.ok(css.includes('.db-room-status-table-inner { min-width: 650px; }'), 'Narrow desktop uses horizontal scroll rather than crushing three action buttons');
assert.ok(css.includes('.db-room-status-table .db-room-actions'), 'Three-button action group has a scoped layout');
console.log('PASS: three action icons fit, ten columns, narrower Nama Tamu and unchanged row height');
