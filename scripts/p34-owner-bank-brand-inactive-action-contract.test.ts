import {test,expect} from 'bun:test';
import {readFileSync,statSync} from 'node:fs';
import {
  bankProviders,ownerBankCode,ownerAccountChannel
} from '../src/lib/owner-account-channel';

const page=readFileSync('src/routes/pengaturan-rekening-owner.tsx','utf8');
const css=readFileSync('src/components/owner-account-cards.css','utf8');

test('Owner-supplied BCA/Mandiri/Jago art has valid locally bundled PNGs',()=>{
  const marks=[
    ['isBca','bca-bingkai-putih-144.png'],
    ['isMandiri','mandiri-bingkai-putih-144.png'],
    ['isBankJago','bank-jago-bingkai-hitam-144.png'],
  ] as const;
  for(const [predicate,file] of marks){
    expect(page).toContain(predicate);
    expect(page).toContain('/assets/banks/'+file);
    const path='public/assets/banks/'+file;
    const bytes=readFileSync(path);
    expect(bytes.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(bytes.readUInt32BE(16)).toBe(144);
    expect(bytes.readUInt32BE(20)).toBe(144);
    expect(statSync(path).size).toBeLessThan(5000);
  }
  expect(page).toContain('owner-account-mark--bca');
  expect(page).toContain('owner-account-mark--mandiri');
  expect(page).toContain('owner-account-mark--jago');
});

test('BCA/Mandiri have white logo frames and Bank Jago black logo frame',()=>{
  expect(css).toContain('.owner-account-mark--bca,');
  expect(css).toContain('.owner-account-mark--mandiri {');
  expect(css).toContain('background:linear-gradient(150deg,#fff,#fffef9');
  expect(css).toContain('.owner-account-mark--jago {');
  expect(css).toContain('background:linear-gradient(150deg,#262424,#111111');
  expect(css).toContain('.owner-account-mark--jago img');
});

test('Bank Jago matches current yellow/black brand scheme and bank code 542',()=>{
  expect(bankProviders).toContain('Bank Jago');
  expect(ownerBankCode('Bank Jago')).toBe('542');
  expect(ownerAccountChannel('Bank Jago')).toBe('bank');
  expect(page).toContain("slug==='bank-jago'||slug==='jago'");
  expect(css).toContain('.owner-account-card[data-provider="bank-jago"]');
  expect(css).toContain('--provider-from:#ffce16');
  expect(css).toContain('--provider-number:#151719');
  expect(css).toContain('color:#191714!important');
});

test('Owner inactive cards are dimmed but Activate stays clear and functional',()=>{
  expect(page).toContain('data-active={bank.active}');
  expect(page).toContain("bank.active?'✓ AKTIF':'NONAKTIF'");
  expect(page).toContain('data-activate={!bank.active}');
  expect(page).toContain("bank.active?'Nonaktifkan':'Aktifkan'");
  expect(css).toContain('.owner-account-card[data-active="false"] .owner-account-card-head,');
  expect(css).toContain('.owner-account-card[data-active="false"] .owner-account-card-details');
  expect(css).toContain('filter:grayscale(.91) saturate(.2)');
  expect(css).toContain('.owner-account-card[data-active="false"] .owner-account-card-actions');
  expect(css).toContain('.owner-account-card-actions button[data-activate="true"]');
  expect(page).toContain('onClick={()=>void toggle(bank)}');
});

test('Ubah and toggle are premium 3D actions with hover/press/focus and reduced motion',()=>{
  expect(page).toContain('data-account-action="edit"');
  expect(page).toContain('data-account-action="toggle"');
  expect(css).toContain('button:not(:disabled):hover');
  expect(css).toContain('translateY(-3px) scale(1.025)');
  expect(css).toContain('button:not(:disabled):active');
  expect(css).toContain('translateY(2px) scale(.985)');
  expect(css).toContain('.owner-account-card-actions button:focus-visible');
  expect(css).toContain('@media(prefers-reduced-motion:reduce)');
  expect(css).toContain('transition:none!important');
  expect(css).toContain('button:disabled');
});

test('Account state still belongs to existing Owner-only RPC and staff cards remain read-only',()=>{
  expect(page).toContain('canManage={owner}');
  expect(page).toContain('{canManage&&<footer className="owner-account-card-actions">');
  expect(page).toContain("if (!owner || busy || banks.loading || !!banks.error) return;");
  expect(page).toContain("rpc('upsert_finance_bank_account'");
  expect(page).toContain('verifiedBankRow');
  expect(page).toContain("&& (owner || row.active)");
  expect(page).not.toContain('service_role');
});
