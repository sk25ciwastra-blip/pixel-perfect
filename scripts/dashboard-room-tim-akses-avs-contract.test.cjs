// Baturaden 25 — source-level guard for Status Kamar only.
// Does not contact Cloud or perform a live Check-in / Check-out.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const view=readFileSync('src/routes/index.tsx','utf8');
const css=readFileSync('src/components/dashboard-panel.css','utf8');
const tim=readFileSync('src/components/tim-akses.css','utf8');

const start=view.indexOf('<table className="pemisah-kolom db-room-status-grid');
const end=view.indexOf('</table>',start);
assert.ok(start>=0 && end>start, 'Dashboard Status Kamar table exists');
const table=view.slice(start,end+8);
const header=table.slice(table.indexOf('<thead'),table.indexOf('</thead>'));
const headings=[...header.matchAll(/<th\s+scope="col"[^>]*>([^<]+)<\/th>/g)].map(m=>m[1]);
assert.deepEqual(headings,[
  'AVS','Tipe Kamar','No. Kamar','Nama Tamu','ID Transaksi',
  'Kode Paket','CI','CO','Timer','Aksi'
], 'Owner-approved exact ten-column order');
const rowStart=table.indexOf('<tr key={room.id}');
const row=table.slice(rowStart,table.indexOf('</tr>',rowStart)+5);
assert.ok(rowStart>=0, 'Room row exists');
assert.equal((row.match(/<td(?=[\s>])/g)||[]).length,10,'Exactly ten body cells');
const cellOffsets=[...row.matchAll(/<td(?=[\s>])/g)].map(m=>m.index);
const cells=cellOffsets.map((offset,i)=>row.slice(offset,cellOffsets[i+1] ?? row.length));
const markers=[
  'data-state={avsState}', 'roomType?.name', 'db-room-number',
  'guest.full_name', 'setDetailTransactionId(item.id)', 'kodePaket(packageItem?.name)',
  'item?.started_at', 'item?.ends_at', 'formatSisaTabel(batasTimer ?? null, sekarang)',
  'onClick={() => void checkOut(item.id)}'
];
markers.forEach((marker,index)=>{
  assert.ok(cells[index]?.includes(marker), 'Expected '+marker+' in room column '+(index+1));
});
assert.ok(row.includes('aria-label={`Status kamar: ${labelStatus}`}'), 'AVS status remains readable to screen readers');
assert.ok(row.includes('role="img" data-state={avsState}'), 'AVS is an indicator lamp, not a button');
assert.ok(row.includes('data-state={avsState}'),'Dynamic AVS state');
for(const state of ['occupied','booking','late','expired','overtime']){
  assert.ok(css.includes(`[data-state="${state}"]`), 'AVS light color for '+state);
}
assert.ok(view.includes('sisa?.status === "expired" ? "overtime" : "occupied"'), 'Stay overdue AVS uses actual timer state');
assert.ok(view.includes('!checkoutRoleAllowed') && view.includes('room.status !== "ready"'), 'Booking Check-in access and HK gates unchanged');
assert.ok(row.includes('onClick={() => void navigate({ to: "/booking"'), 'Booking Check-in opens secured Booking route');
assert.ok(row.includes('openWhatsApp(guest.phone'), 'WhatsApp action preserved');
assert.ok(row.includes('onClick={() => void checkOut(item.id)}'), 'Checkout action preserved');
assert.ok(view.includes('db-room-status-table mx-4 mb-3 min-h-0 min-w-0 flex-1 overflow-auto'), 'Table scroll and fixed panel preserved');
assert.ok(css.includes('.db-room-status-grid {\n  height: auto;'), 'Rows use natural height, never forced to expand');
assert.ok(!css.includes('.db-room-status-grid[data-few-rooms="true"]'), 'No full-height short-row regression');
for (const token of ['--premium-paper','--finance-paper-satin','--premium-ink','--premium-line','--premium-panel-shadow','--font-sans']) {
  assert.ok(tim.includes(token), 'Original Tim & Akses uses '+token);
  assert.ok(css.includes(token), 'Room table adopts Tim & Akses token '+token);
}
assert.ok(css.includes('.db-panel-operasional .db-room-status-table .db-room-status-grid'), 'Theme is scoped only to the room-status table');
assert.ok(!view.includes('data-few-rooms={'), 'Never stretch short room rows again');
console.log('PASS: Tim & Akses styling, AVS lamp and exact compact ten-column Status Kamar; actions remain secured');
