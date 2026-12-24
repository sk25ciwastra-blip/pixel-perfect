import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewDays,previewTotals,previewCommission,previewActivity,PREVIEW_STAFF} from '../src/lib/kinerja-karyawan-preview';
const dec=previewDays('2026-12');
assert.equal(dec.length,24);
assert.equal(dec.at(-1)?.status,'BERJALAN');
assert.equal(previewCommission(dec.at(-1)!),0);
assert.equal(previewDays('2026-11').length,30);
assert.equal(previewDays('2027-01').length,0);
assert.equal(previewDays('2026-12',1).length,1);
assert.equal(previewDays('2026-12',99).length,24);
assert.equal(previewDays('2026-12',0).length,0);
for(const s of PREVIEW_STAFF){
 const t=previewTotals(dec,s.id);
 const previous=previewTotals(previewDays('2026-12',23),s.id);
 assert.equal(t.commission,previous.commission);
 assert.ok(t.revenue>=previous.revenue&&t.transactions>=previous.transactions&&t.tasks>=previous.tasks);
 assert.equal(t.commission,dec.filter(r=>r.status==='FINAL').reduce((sum,r)=>sum+r[s.id].commission,0));
 assert.deepEqual(previewTotals([],s.id),{revenue:0,transactions:0,tasks:0,commission:0});
}
assert.equal(PREVIEW_STAFF.reduce((sum,s)=>sum+previewTotals(dec,s.id).commission,0),dec.reduce((sum,r)=>sum+previewCommission(r),0));
const view=readFileSync('src/components/kinerja-karyawan-preview.tsx','utf8');
assert.match(view,/DATA CONTOH/);
assert.match(view,/bukan transaksi, absensi atau komisi sebenarnya/);
assert.doesNotMatch(view,/supabase|useTable\(|fetch\(|rpc\(|localStorage/);
const finance=readFileSync('src/routes/keuangan.tsx','utf8');
assert.doesNotMatch(finance,/<KinerjaKaryawanPreview/);
assert.match(finance,/to:'\/kinerja-karyawan'/);
const route=readFileSync('src/routes/kinerja-karyawan.tsx','utf8');
assert.match(route,/!masuk\|\|!canViewKinerjaPreview/);
assert.match(route,/<KinerjaKaryawanPreview\/>/);
assert.doesNotMatch(route,/tanpaJudul/);
assert.match(view,/keuangan-tim-akses\.css/);
assert.match(view,/kf-halaman kk-preview/);
const header=readFileSync('src/components/latar-header.tsx','utf8');
assert.match(header,/header-kinerja-karyawan\.jpg/);
assert.match(header,/'\/kinerja-karyawan': \{ tema: 'kinerja-tim'/);
assert.match(finance,/tab === 'Setoran' \? 'Sesi Kas' : tab === 'Arus Kas' \? 'Riwayat'/);
assert.match(finance,/label !== 'Setoran' && label !== 'Arus Kas'/);
console.log('PASS: synthetic period rollover, accumulations, final-only commission and isolated standalone preview');

for(const s of PREVIEW_STAFF){
 const m=previewActivity(dec,s.id),t=previewTotals(dec,s.id);
 assert.ok(Object.values(previewActivity([],s.id)).every(n=>n===0));
 if(s.id==='c')assert.equal(m.cleaned+m.linen+m.roomChecks+m.maintenanceReports,t.tasks);
 else {
   assert.equal(m.cashAmount+m.qrisAmount+m.transferAmount,t.revenue);
   assert.equal(m.bookings+m.walkIns,t.transactions);
   assert.ok(m.paidBookings<=m.bookings);
   assert.ok(m.cashCount+m.qrisCount+m.transferCount>=t.transactions);
   assert.ok(m.expenseEntries>=m.expenseCount);
 }
}
assert.match(view,/Lihat Detail/);
assert.match(view,/StaffPerformanceDialog/);

assert.match(view,/tim-akses\.css/);
assert.match(view,/kk-summary-table/);
assert.match(view,/RevenueTrend/);
assert.match(view,/PaymentChart/);
