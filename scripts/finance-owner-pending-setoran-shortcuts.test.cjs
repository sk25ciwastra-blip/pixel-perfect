const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const page=readFileSync('src/routes/keuangan.tsx','utf8');
const css=readFileSync('src/components/keuangan-sesi-setoran-layout.css','utf8');
const dialog=readFileSync('src/components/owner-deposit-approval-dialog.tsx','utf8');
const banner=page.slice(page.indexOf('{isOwner && (tab === \'Sesi Kas\' || tab === \'Closing\')'),page.indexOf('{isOwner && tab === \'Ringkasan\''));
const history=page.slice(page.indexOf('<Panel judul="Riwayat Closing"'),page.indexOf('</AlertDialog>',page.indexOf('<Panel judul="Riwayat Closing"')));

test('Owner can find pending Setoran directly from Sesi Kas and Closing, not only Setoran tab',()=>{
  assert.match(banner,/isOwner && \(tab === 'Sesi Kas' \|\| tab === 'Closing'\)/);
  assert.match(banner,/!deposits\.loading && !deposits\.error/);
  assert.match(banner,/data-owner-pending-deposit-shortcut/);
  assert.match(banner,/Setoran Menunggu Persetujuan Owner/);
  assert.match(banner,/Closing sudah FINAL/);
  assert.match(banner,/deposits\.rows\.filter\(row => row\.status === 'MENUNGGU_KONFIRMASI_OWNER'\)/);
  assert.match(banner,/sessions\.rows\.find\(row => row\.id === deposit\.session_id\)/);
  assert.match(banner,/rupiah\(Number\(deposit\.amount\)\)/);
  assert.match(banner,/setOwnerDepositReviewId\(deposit\.id\)/);
});

test('FINAL Closing remains read-only while pending Setoran is clearly indicated',()=>{
  assert.match(page,/tab === 'Riwayat' && !isTraining/);
  assert.match(history,/className="kf-closing-stamp" data-status=\{status\}/);
  assert.match(page,/rows.some\(d=>d.status==='MENUNGGU_KONFIRMASI_OWNER'\)\) return 'MENUNGGU'/);
  assert.match(history,/onClick=\{\(\)=>setClosingDetailSessionId\(session.id\)\}/);
  assert.match(history,/isOwner && !deposits.loading && !deposits.error/);
  assert.match(history,/row.session_id === closingDetailSession.id && row.status === 'MENUNGGU_KONFIRMASI_OWNER'/);
  assert.doesNotMatch(history,/rpc\(|\.insert\(|\.update\(|\.delete\(/);
  assert.match(page,/kf-closing-detail-pending/);
  assert.match(page,/Closing FINAL tidak memerlukan persetujuan ulang/);
  assert.match(page,/setClosingDetailSessionId\(null\)/);
  assert.match(page,/setOwnerDepositReviewId\(pending\.id\)/);
  assert.match(history,/<AlertDialogTitle className="sr-only">Detail Closing<\/AlertDialogTitle>/);
});

test('Only explicit Owner review dialog can decide; no automatic acceptance or mutation',()=>{
  assert.match(page,/const isOwner = posisiKode === 'owner' && !isTraining/);
  assert.match(page,/selected=\{isOwner \? deposits\.rows\.find\(d=>d\.id===ownerDepositReviewId && d\.status==='MENUNGGU_KONFIRMASI_OWNER'\) \?\? null : null\}/);
  assert.match(page,/onDecision=\{decideDeposit\}/);
  assert.match(dialog,/reviewOwnerDeposit\(selected,session,deposits,sessions\)/);
  assert.match(dialog,/confirmedReceipt/);
  assert.match(dialog,/review\?\.canAccept && confirmedReceipt/);
  assert.match(dialog,/Menekan Terima berarti Owner menyatakan setoran benar-benar sudah diterima/);
  assert.match(dialog,/Konfirmasi Diterima/);
  assert.doesNotMatch(banner,/rpc\(|\.insert\(|\.update\(|\.delete\(/);
});

test('High contrast, responsive Owner shortcuts without hiding buttons',()=>{
  assert.match(css,/\.kf-halaman \.kf-owner-pending-banner \{/);
  assert.match(css,/\.kf-owner-pending-banner-header h3 \{[\s\S]*?color: #241b11/);
  assert.match(css,/\.kf-owner-pending-banner-amount \{[\s\S]*?font-size: 18px/);
  assert.match(css,/\.kf-owner-pending-banner-action:focus-visible/);
  assert.match(css,/@media\(max-width:670px\)/);
  assert.match(css,/@media\(max-width:400px\)/);
  const scoped=css.slice(css.indexOf('Owner deposit review shortcuts'));
  assert.doesNotMatch(scoped,/display:\s*none|pointer-events:\s*none/);
});
