// Baturaden 25 — source-level guard for Status Kamar only.
// Does not contact Cloud or perform a live Check-in / Check-out.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const view=readFileSync('src/routes/index.tsx','utf8');
const css=readFileSync('src/components/dashboard-panel.css','utf8');
const tim=readFileSync('src/components/tim-akses.css','utf8');
const guestAction=readFileSync('src/components/tambah-tamu-action.tsx','utf8');

const start=view.indexOf('<table className="pemisah-kolom db-room-status-grid');
const end=view.indexOf('</table>',start);
assert.ok(start>=0 && end>start, 'Dashboard Status Kamar table exists');
const table=view.slice(start,end+8);
const bodyStart=view.indexOf('<table className="pemisah-kolom db-room-status-grid',end+8);
const bodyEnd=view.indexOf('</table>',bodyStart);
assert.ok(bodyStart>=0 && bodyEnd>bodyStart,'Scrollable room body table exists');
const bodyTable=view.slice(bodyStart,bodyEnd+8);
const header=table.slice(table.indexOf('<thead'),table.indexOf('</thead>'));
const headings=[...header.matchAll(/<th\s+scope="col"[^>]*>([^<]+)<\/th>/g)].map(m=>m[1]);
assert.deepEqual(headings,[
  'AVS','Tipe Kamar','No. Kamar','Nama Tamu','ID Transaksi',
  'Kode Paket','CI','CO','Timer','Aksi'
], 'Owner-approved exact ten-column order');
const rowStart=bodyTable.indexOf('<tr key={`${room.id}:${item?.id ?? \'tanpa-transaksi\'}`}');
const row=bodyTable.slice(rowStart,bodyTable.indexOf('</tr>',rowStart)+5);
assert.ok(rowStart>=0, 'Room row exists');
assert.equal((row.match(/<td(?=[\s>])/g)||[]).length,10,'Exactly ten body cells');
const cellOffsets=[...row.matchAll(/<td(?=[\s>])/g)].map(m=>m.index);
const cells=cellOffsets.map((offset,i)=>row.slice(offset,cellOffsets[i+1] ?? row.length));
const markers=[
  'data-state={avsState}', 'roomType?.name', 'db-room-number',
  'guest.full_name', 'setDetailTransactionId(item.id)', 'kodePaket(packageItem?.name)',
  'item?.started_at', 'item?.ends_at', 'formatTimerKamar(batasTimer ?? null, sekarang)',
  'onClick={() => void checkOut(item.id)}'
];
markers.forEach((marker,index)=>{
  assert.ok(cells[index]?.includes(marker), 'Expected '+marker+' in room column '+(index+1));
});
assert.ok(row.includes('aria-label={`Status kamar: ${labelStatus}`}'), 'AVS status remains readable to screen readers');
assert.ok(row.includes('role="img" data-state={avsState}'), 'AVS is an indicator lamp, not a button');
assert.ok(row.includes('data-state={avsState}'),'Dynamic AVS state');
for(const state of ['occupied','booking','late','grace','expired','overtime']){
  assert.ok(css.includes(`[data-state="${state}"]`), 'AVS light color for '+state);
}
assert.ok(view.includes('roomAvsPresentation(Boolean(terisi), terisi ? item?.ends_at : null, sekarang, sisa?.status)'), 'Visual AVS follows actual checkout deadline');
assert.ok(view.includes('!checkoutRoleAllowed') && view.includes('room.status !== "ready"'), 'Booking Check-in access and HK gates unchanged');
assert.ok(row.includes('onClick={() => void navigate({ to: "/booking"'), 'Booking Check-in opens secured Booking route');
assert.ok(row.includes('openWhatsApp(guest.phone'), 'WhatsApp action preserved');
assert.ok(row.includes('<TambahTamuAction') && row.includes('compactTrigger'),
  'Tambah Tamu icon is a direct fourth action for both Booking and occupied rooms');
assert.ok(row.includes('transactionId={item.id}') &&
  row.includes('guestCount={item.guest_count}') && row.includes('onSuccess={refreshSemua}'),
  'Icon uses actual transaction, current guest count, and refreshes dashboard');
assert.ok(row.indexOf('<TambahTamuAction') > row.indexOf('openWhatsApp(guest.phone'),
  'Guest action appears next to WA before room transfer/check-in/checkout');
assert.ok(guestAction.includes('compactTrigger') &&
  guestAction.includes("aria-label={'Tambah Tamu transaksi ' + transactionNumber}"),
  'Compact button retains accessible transaction-specific name');
assert.ok(guestAction.includes('createPortal(<div') &&
  guestAction.includes('document.body)'), 'Popup remains visible beyond scrollable room table');
assert.equal((table.match(/w-\\[116px\\]/g) || []).length, 1,
  'Fixed header reserves action width for four buttons');
assert.equal((bodyTable.match(/w-\\[116px\\]/g) || []).length, 1,
  'Scrollable body colgroup matches fixed header');
assert.ok(css.includes('nth-child(4) { width: 13%; }') &&
  css.includes('nth-child(10) { width: 18%; }'),
  'Desktop shares guest name space with four-action column');
assert.ok(css.includes('.db-room-status-table .db-room-actions') &&
  css.includes('width: 24px;') && css.includes('flex-wrap: nowrap;'),
  'Four icons stay compact, on one line with horizontal overflow fallback');

assert.ok(row.includes('onClick={() => void checkOut(item.id)}'), 'Checkout action preserved');
assert.ok(view.includes('db-room-status-table mx-4 mb-0 min-h-0 min-w-0 flex-1 flex flex-col overflow-x-auto overflow-y-hidden') && view.includes('db-room-table-scroll min-h-0 flex-1 overflow-y-auto'), 'Table scroll and fixed panel preserved');
assert.ok(css.includes('.db-room-status-table .db-room-status-grid {\n  height: auto;'), 'Rows use natural height, never forced to expand');
assert.ok(!css.includes('.db-room-status-grid[data-few-rooms="true"]'), 'No full-height short-row regression');
for (const token of ['--premium-paper','--finance-paper-satin','--premium-ink','--premium-line','--premium-panel-shadow','--font-sans']) {
  assert.ok(tim.includes(token), 'Original Tim & Akses uses '+token);
  assert.ok(css.includes(token), 'Room table adopts Tim & Akses token '+token);
}
assert.ok(css.includes('.db-panel-operasional .db-room-status-table .db-room-status-grid'), 'Theme is scoped only to the room-status table');
assert.ok(!view.includes('data-few-rooms={'), 'Never stretch short room rows again');
assert.ok(view.includes('className="db-room-number font-bold tabular-nums"'), 'Room number has bold text without capsule');
assert.ok(!view.includes('db-room-number inline-flex'), 'No capsule for No. Kamar');
assert.ok(view.includes('db-room-timer-${avsState}'), 'Timer color tracks AVS status');
assert.ok(css.includes('font-size: 15px;'), 'Timer enlarged for desktop');
assert.ok(css.includes('font-size: 14px;'), 'Timer remains readable on mobile');
assert.ok(css.includes('.db-room-trx-link') && css.includes('border: 1px solid color-mix(in oklab, var(--gold-dark) 70%'), 'Gold-lined transaction capsule');
assert.ok(css.includes('font-weight: 800;'), 'Heading and room number have strong type weight');
assert.ok(css.includes('[data-state="grace"]'), 'Amber status is exclusive to 15m grace');
assert.ok(css.includes('db-room-avs-alert 1.25s ease-in-out infinite'), 'Yellow and red AVS indicators flash');
assert.ok(css.includes('prefers-reduced-motion: reduce'), 'Animation honors reduced-motion setting');
assert.ok(view.includes('label: "Terlambat"'), 'Late Booking legend stays');
assert.ok(!view.includes('label: "Perlu Tindakan", warna: "var(--v0-oranye)"'), 'Orange Perlu Tindakan chip removed');
console.log('PASS: Tim & Akses scoped styling, 10 columns, 15m AVS grace/flashing, readable Timer, no orange chip');
