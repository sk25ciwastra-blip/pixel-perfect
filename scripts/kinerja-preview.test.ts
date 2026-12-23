import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewDays,previewTotals,previewCommission,PREVIEW_STAFF} from '../src/lib/kinerja-karyawan-preview';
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
assert.match(finance,/tab === 'Kinerja Karyawan' && \(isOwner \? <KinerjaKaryawanPreview/);
console.log('PASS: synthetic period rollover, accumulations, final-only commission and isolated owner preview');
