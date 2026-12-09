import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';

const route=readFileSync('src/routes/keuangan.tsx','utf8');
const css=readFileSync('src/components/keuangan.css','utf8');
const actions=route.slice(route.indexOf('  async function closeSession()'),route.indexOf('  /** System-mode FINAL Setoran'));
const modal=route.slice(route.indexOf('<AlertDialog open={closingConfirm !== null}'),route.indexOf('<AlertDialog open={allocationDialog !== null}'));
const allocation=route.slice(route.indexOf('<AlertDialog open={allocationDialog !== null}'),route.indexOf('{depositPopup &&'));

test('Closing opens an internal luxury dialog, never a native browser confirmation',()=>{
  expect(actions).not.toContain('window.confirm(');
  expect(route).not.toContain('window.confirm(');
  expect(actions).toContain('setClosingConfirm({');
  expect(modal).toContain('data-closing-confirm-dialog');
  expect(modal).toContain('Konfirmasi Final Closing');
  expect(modal).toContain('kf-closing-confirm-hero');
  expect(modal).toContain('kf-closing-confirm-mini');
  expect(modal).toContain('kf-closing-confirm-note');
  expect(modal).toContain('kf-closing-confirm-action');
  expect(modal).toContain('Batal');
  expect(modal).toContain('Ya, Finalkan Closing');
});

test('Modal displays official, read-only numbers and a warning about cash receipt',()=>{
  expect(modal).toContain('closingConfirm.wajibSetorCash');
  expect(modal).toContain('closingConfirm.commissionDue');
  expect(modal).toContain('closingConfirm.transfer');
  expect(modal).toContain('closingConfirm?.operationalDate');
  expect(modal).toContain('bukan bukti uang fisik telah diterima Owner');
  expect(modal).not.toContain('<RupiahInput');
  expect(modal).not.toContain('<input');
});

test('Batal is a no-op for backend finance; confirmation rechecks freshness and runs once',()=>{
  expect(modal).toContain('onClick={() => { setClosingConfirm(null); setClosingConfirmError(\'\'); }}');
  expect(actions).toContain('fresh.fingerprint !== autoClosing.data.fingerprint');
  expect(actions).toContain('closingConfirmInFlight.current = true;');
  expect(actions).toContain('current.fingerprint !== details.fingerprint');
  expect(actions).toContain("rpc('close_finance_cash_session_allocated'");
  expect(allocation).toContain('data-closing-allocation-dialog');
  expect(allocation).not.toContain('Dibawa dahulu');
  expect(allocation).not.toContain('Setor dahulu');
  expect(allocation).toContain("{method==='CASH'?'Setor Cash':'Setor Transfer'}");
  expect(actions).toContain('_expected_fingerprint: details.fingerprint');
  expect(actions).toContain('closingConfirmInFlight.current = false;');
  expect(modal).toContain('disabled={busy}');
  expect(modal).toContain('onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }}');
  expect(allocation).toContain('Finalkan & Kirim Permintaan Setor');
  expect(modal).toContain('onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }}');
});

test('Popup visuals use black/gold 3D treatment with responsive layout and reduced motion',()=>{
  expect(css).toContain('.kf-closing-confirm-dialog {');
  expect(css).toContain('.kf-closing-confirm-hero {');
  expect(css).toContain('.kf-closing-confirm-seal {');
  expect(css).toContain('.kf-closing-confirm-action {');
  expect(css).toContain('box-shadow:');
  expect(css).toContain('linear-gradient(');
  expect(css).toContain('@media (prefers-reduced-motion:reduce)');
  expect(modal).toContain('max-h-[min(90dvh,760px)]');
  expect(modal).toContain('overflow-y-auto');
});
