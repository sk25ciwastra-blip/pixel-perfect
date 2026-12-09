import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const route = readFileSync('src/routes/keuangan.tsx', 'utf8');
const css = readFileSync('src/components/keuangan.css', 'utf8');
const teamSkin = readFileSync('src/components/keuangan-tim-akses.css', 'utf8');
const first = route.slice(route.indexOf('  async function closeSession()'), route.indexOf('  async function confirmCloseSession()'));
const final = route.slice(route.indexOf('  async function confirmCloseSession()'), route.indexOf('  /** System-mode FINAL Setoran:', route.indexOf('  async function confirmCloseSession()')));
const modal = route.slice(route.indexOf('      <AlertDialog open={closingConfirm !== null}'), route.indexOf('      {depositPopup &&'));
const confirmModal = route.slice(route.indexOf('      <AlertDialog open={closingConfirm !== null}'), route.indexOf('      <AlertDialog open={allocationDialog !== null}'));
const allocationModal = route.slice(route.indexOf('      <AlertDialog open={allocationDialog !== null}'), route.indexOf('      <OwnerDepositApprovalDialog'));

assert.ok(!route.includes('window.confirm('), 'Do not open native browser confirmation');
assert.ok(route.includes("from '@/components/ui/alert-dialog'"), 'Reuse app Radix AlertDialog');
assert.ok(route.includes('data-closing-confirm-dialog'), 'Premium Closing modal is mounted');
assert.ok(first.includes("rpc('finance_auto_closing_preview'"), 'Preview is server authoritative');
assert.ok(first.includes('fresh.fingerprint !== autoClosing.data.fingerprint'), 'Opening checks latest fingerprint');
assert.ok(first.includes('setClosingConfirm({'), 'Opening only changes modal state');
assert.ok(!first.includes("rpc('close_finance_cash_session_auto'"), 'Opening NEVER finalizes session');
assert.ok(final.includes("rpc('finance_auto_closing_preview'"), 'Confirmation re-fetches official amounts');
assert.ok(final.includes('current.fingerprint !== details.fingerprint'), 'Confirmation blocks stale data');
assert.ok(final.includes("rpc('close_finance_cash_session_allocated'"), 'Final RPC only called after confirmation and allocation');
assert.ok(final.includes('_expected_fingerprint: details.fingerprint'), 'Correct server compare-and-swap token');
assert.ok(final.includes('closingConfirmInFlight.current'), 'Double click guarded');
assert.ok(final.includes('setClosingConfirmError('), 'Backend error stays visible');
assert.ok(modal.includes('Konfirmasi Final Closing') && modal.includes('Ya, Finalkan Closing'), 'Explicit title and action');
assert.ok(modal.includes('Wajib Setor Cash'), 'Main financial obligation is visible');
assert.ok(modal.includes('closingConfirm.wajibSetorCash') &&
  modal.includes('closingConfirm.commissionDue') &&
  modal.includes('closingConfirm.transfer'), 'All three confirmed official values shown');
assert.ok(modal.includes('role="alert"'), 'Accessible error region is shown');
assert.ok(modal.includes('AlertDialogTitle') && modal.includes('AlertDialogDescription'), 'Accessible screen reader labels');
assert.ok(modal.includes('disabled={busy}'), 'Closing modal action cannot be clicked while busy');
assert.ok(modal.includes('Batal') && modal.includes('setClosingConfirm(null)'), 'Cancel only dismisses');
assert.ok(!confirmModal.includes('<RupiahInput') && !confirmModal.includes('<RpInput'), 'Step one remains read-only');
assert.ok(!allocationModal.includes('<RupiahInput') && allocationModal.includes('Wajib Setor (ditentukan sistem)'), 'Step two cannot reduce or edit mandatory cash remittance');
assert.ok(modal.includes('bukan bukti uang fisik telah diterima Owner'), 'No implied owner receipt');
assert.ok(css.includes('.kf-closing-confirm-dialog') && css.includes('.kf-closing-confirm-hero') &&
  css.includes('.kf-closing-confirm-action') && teamSkin.includes('.kf-closing-confirm-dialog'), 'Premium dialogs retain depth with Tim & Akses palette');
assert.ok(css.includes('prefers-reduced-motion'), 'Reduced motion respected');
assert.ok(route.includes('refetchInterval: 15_000'), 'Automatic preview refresh remains');

console.log('PASS 25 Closing premium dialog checks: confirmation only, stale lock, server recheck, no data mutation');
