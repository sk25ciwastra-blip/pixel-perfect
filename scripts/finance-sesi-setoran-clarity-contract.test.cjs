// Read-only UI source contract for Owner-approved Sesi Kas and Setoran clarity.
// Does not query or mutate LIVE finance records or Closing allocations.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const page=readFileSync('src/routes/keuangan.tsx','utf8');
const history=readFileSync('src/components/riwayat-setoran-keuangan.tsx','utf8');
const css=readFileSync('src/components/keuangan-sesi-setoran-layout.css','utf8');

const idx=(text)=>page.indexOf(text);
const operasional=idx('<Panel judul="Sesi Kas Operasional"');
const cards=idx('kf-session-kpi-section');
const setoran=idx('<Panel judul="Status Setoran Sesi"');
const closing=idx('<Panel judul="Riwayat Closing"');
assert.ok(operasional>0&&cards>operasional&&setoran>cards&&closing>setoran,
  'Sesi Kas order must be operational session, seven detailed KPIs, setoran state, Closing archive');
assert.ok(page.includes('Rincian Penerimaan dan Pengeluaran'));
assert.equal((page.match(/<button type="button" key={judul} onClick=\{\(\) => pilihTab\(judul/g)||[]).length,1,
  'Seven KPI navigation buttons remain available exactly once');
for(const method of ["'Penerimaan Sesi'","'Cash'","'QRIS'","'Transfer'","'Komisi'","'Refund'","'Pengeluaran'"]) {
  const main=page.slice(cards,closing);
  assert.ok(main.includes(method),'KPI option preserved: '+method);
}
assert.ok(page.includes('kf-session-kpis grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4'),
  'Four columns desktop with responsive smaller breakpoints');
assert.ok(page.includes('data-system-auto-deposit-list'), 'System Closing allocation remains');
assert.ok(page.includes('Ajukan Setoran Wajib')&&page.includes('submitAutoDeposit(session.id)'),
  'Manual Setoran button still invokes existing guarded handler');
assert.ok(page.includes('Periksa Setoran')&&page.includes('setOwnerDepositReviewId(deposit.id)'),
  'Owner review and explicit approval remain unchanged');
assert.ok(page.includes('depositAuditAlerts.length > 0'), 'Over-allocation audit remains');
assert.ok(page.includes('data-status={status}')&&page.includes('Menunggu keputusan'),
  'Allocation status differentiates accepted, waiting and unsubmitted');
assert.ok(page.includes('Status Setoran Sesi'),'Duplicated total/expense/refund footer replaced with actual deposit status');
assert.ok(!page.includes('Ringkasan Hari Ini" kanan={'),
  'No repeated session income/expense/refund values in a second footer');
assert.ok(page.includes('closingDetailSessionId')&&page.includes('setClosingDetailSessionId(session.id)'),
  'Read-only Closing detail popup opens by session');
assert.ok(page.includes('kf-closing-history-dialog'),'Closing detail visually matches finance Tim & Akses');
for(const field of [
 'Cash Diharapkan','Komisi Resmi','Komisi Dibayar Cash (Tercatat)',
 'Sisa Komisi','Cash Fisik','Alokasi Setoran Cash/Transfer',
 'Setoran Diterima Owner','Selisih Cash'])assert.ok(page.includes(field),field);
assert.ok(page.includes('Menunggu verifikasi')===false || page.includes('Belum terverifikasi'),
 'Missing data shows neutral state');
assert.ok(page.includes("closingDetailAutomatic?'Tidak dihitung dalam Closing otomatis'"),
 'Auto Closing must not invent cash difference verification status');
assert.ok(page.includes('session.status === \'FINAL\''),'Closing archive remains FINAL-only');
assert.ok(page.includes('closingCommissionFigures('),'Official commission calculation kept');
assert.ok(page.includes("d.status === 'DITERIMA'"),'Owner receipt derived only from accepted Setoran');
assert.ok(page.includes('commissionHistory.data?.[session.id]?.amount'),'Retro commission history still sourced');
assert.ok(history.includes('kf-setoran-history-kpis'),'Received/pending separated in readable summary');
assert.ok(history.includes('SetoranHistoryDetailDialog'),'Legacy official detail popup retained');
assert.ok(history.includes('data-status={d.status}'),'Approval state preserved');
assert.ok(history.includes('wib(d.confirmed_at)'), 'Decision timestamp moved into status column');
assert.ok(history.includes('filter === \'SEMUA\''),'Functional history status filter retained');
assert.ok(history.includes('setSearch(e.target.value)'),'History text search functional');
assert.ok(history.includes('setPage(p=>p+1)'),'History pagination retained');
assert.ok(history.includes('setoranEfektif(deposits)'),'Rejected deposits stay excluded from totals');
assert.ok(!history.includes('Muat ulang'),'Redundant reload action removed');
assert.ok(css.includes('grid-template-columns: repeat(4, minmax(0,1fr))'));
assert.ok(css.includes('.kf-halaman .kf-setoran-allocation'),'Only finance Setoran cards styled');
assert.ok(css.includes('.kf-halaman .kf-closing-history-table'),'Only finance Closing table styled');
assert.ok(css.includes('@media (max-width:700px)'),'HP responsive');
assert.ok(page.includes("import '@/components/keuangan-tim-akses.css';\nimport '@/components/keuangan-sesi-setoran-layout.css';"),
 'Existing Tim & Akses styling takes precedence before scoped additions');
assert.ok(!css.includes('display: none')&&!css.includes('pointer-events: none'), 'No controls hidden or disabled');
console.log('PASS: Sesi Kas / Setoran layout hierarchy and all financial actions and original numbers preserved');
