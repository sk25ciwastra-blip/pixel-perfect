import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewDays,previewTotals,previewCommission,previewActivity,previewHousekeeping,previewFinance,previewAchievements,previewHallOfFame,rankAchievementScores,previewSalary,PREVIEW_STAFF} from '../src/lib/kinerja-karyawan-preview';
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

const fi=previewFinance(dec);assert.equal(fi.net,fi.gross-fi.commission-fi.expense);
const hk=previewHousekeeping(dec);assert.equal(hk.cleaned,previewActivity(dec,'c').cleaned);assert.ok(hk.averageMinutes!==null);assert.equal(previewHousekeeping([]).averageMinutes,null);
const records=previewAchievements('2026-12',24),early=previewAchievements('2026-12',1);
assert.equal(records.length,12);
assert.ok(records.every((r,i)=>r.value>=early[i]!.value));
assert.equal(previewAchievements('2026-11',0).every(r=>r.holders.length===0),true);
const slip=previewSalary('2026-12',dec,'a');assert.equal(slip.issuance,'2027-01-01');assert.equal(slip.issued,false);assert.equal(slip.net,slip.paid+slip.remaining);assert.equal(slip.commission,previewTotals(dec,'a').commission);
assert.ok(previewSalary('2026-11',previewDays('2026-11'),'a').issued);
assert.equal(previewSalary('2026-11',previewDays('2026-11',1),'a').issued,false);
assert.equal(previewSalary('2027-01',[],'a').net,0);

const monthly=records.find(r=>r.id==='monthly-team')!;assert.equal(monthly.holders[0]?.date,'2026-11-01');assert.equal(monthly.holders[0]?.endDate,'2026-11-30');assert.equal(monthly.value,previewFinance(previewDays('2026-11')).gross);
assert.equal(previewAchievements('2026-11',7).find(r=>r.id==='weekly-team')?.holders.length,0);
assert.ok(records.find(r=>r.id==='weekly-team')!.holders.every(h=>(new Date(h.endDate).getTime()-new Date(h.date).getTime())/86400000===6));
assert.equal(records.find(r=>r.id==='new-guests')?.value,Math.max(previewActivity(previewDays('2026-11'),'a').newGuests,previewActivity(previewDays('2026-11'),'b').newGuests));

const allTime=previewHallOfFame();assert.equal(allTime.length,12);
assert.ok(allTime.every(r=>r.ranking.length===new Set(r.ranking.map(x=>x.id+':'+x.date+':'+x.endDate)).size));
for(const item of allTime){assert.equal(item.ranking[0]?.value??0,item.value);assert.ok(item.recordHistory.every((r,i)=>i===0||r.value>item.recordHistory[i-1]!.value));}
const sample=(id:'a'|'b',value:number,date:string)=>({id,name:id,date,endDate:date,value});
const a1=sample('a',2500000,'2026-11-01'),b1=sample('b',2100000,'2026-11-02'),equal=sample('b',2500000,'2026-12-01'),b2=sample('b',2800000,'2027-01-01');
assert.equal(rankAchievementScores([equal,b1,a1]).ranking[0]?.id,'a');
const ranking=rankAchievementScores([b2,a1,b1,equal]);
assert.deepEqual(ranking.ranking.map(r=>r.id),['b','a','b','b']);
assert.equal(rankAchievementScores([b2,b2,a1]).ranking.length,2);
assert.deepEqual(ranking.history.map(r=>r.value),[2500000,2800000]);
assert.equal(allTime.find(r=>r.id==='monthly-team')?.ranking.length,1);
assert.doesNotMatch(view,/<AchievementPanel period=/);

assert.ok(allTime.find(r=>r.id==='cleaned')!.ranking.slice(0,3).every(r=>r.id==='c'));
assert.equal(allTime.find(r=>r.id==='cleaned')!.ranking.slice(0,3).length,3);
const teamDaily=allTime.find(r=>r.id==='revenue-team')!;
for(const r of teamDaily.ranking){const source=[...previewDays('2026-11'),...previewDays('2026-12')].filter(d=>d.date===r.date);assert.deepEqual(r.members,PREVIEW_STAFF.filter(s=>previewActivity(source,s.id).activeDays>0).map(s=>s.id));}
assert.ok(teamDaily.ranking.some(r=>r.members?.length===2));

assert.doesNotMatch(view,/Riwayat Rekor/);
assert.match(view,/hall-of-fame-laurel\.webp/);
assert.match(view,/AchievementHeading/);
assert.match(view,/kk-team-portraits/);

assert.match(view,/hall-of-fame-podium\.webp/);
assert.match(view,/hall-of-fame-stage\.webp/);
assert.match(view,/kk-record-group-title/);

// Staff retain navigation but must never mount the synthetic Owner preview.
assert.match(route,/if\(peran!=='owner'\)return[^\n]*<UnderConstruction\/>/);
assert.ok(route.indexOf("if(peran!=='owner')return") < route.indexOf('<KinerjaKaryawanPreview/>'));
assert.match(route,/UNDER CONSTRUCTION/);
assert.match(route,/lazy\(\(\)=>import\(/);
