import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {
  bankProviders,ewalletProviders,compareOwnerProviderNames,ownerBankCode
} from '../src/lib/owner-account-channel';

const page=readFileSync('src/routes/pengaturan-rekening-owner.tsx','utf8');
const styles=readFileSync('src/components/owner-account-cards.css','utf8');

test('Owner provider options and visible cards sort A-Z without touching bank data',()=>{
  expect([...bankProviders].sort(compareOwnerProviderNames)).toEqual([...bankProviders]);
  expect([...ewalletProviders].sort(compareOwnerProviderNames)).toEqual([...ewalletProviders]);
  expect(bankProviders).toContain('AlloBank');
  expect(bankProviders).toContain('Superbank');
  expect(page).toContain('sortedBankProviders.map');
  expect(page).toContain('sortedEwalletProviders.map');
  expect(page).toContain('.sort((a,b)=>compareOwnerProviderNames(a.bank_name,b.bank_name))');
  expect(page).toContain("banks.rows.filter(row=>ownerAccountChannel(row.bank_name,row.logo_key)==='bank' && (owner || row.active))");
});

test('official bank code display maps exact provider names, including aliases',()=>{
  for(const [name,code] of [
    ['AlloBank','567'],['Allo Bank','567'],['Superbank','562'],
    ['BCA','014'],['BNI','009'],['BRI','002'],
    ['Danamon','011'],['Mandiri','008'],['Bank Mandiri','008']
  ]){
    expect(ownerBankCode(name)).toBe(code);
  }
  expect(ownerBankCode('Unlisted Bank')).toBeNull();
  expect(page).toContain("ownerBankCode(bank.bank_name)");
});

test('shared Pengaturan header restored without duplicate page-only premium hero',()=>{
  expect(page).toContain('<Kerangka judul="Rekening Bank & E-Wallet"');
  expect(page).toContain('<SubPengaturan>');
  expect(page).not.toContain('owner-accounts-intro');
  expect(page).toContain('owner-accounts-tabbar');
  expect(page).toContain('owner-accounts-grid');
});

test('add / cancel labels match action and edit retains guarded RPC',()=>{
  expect(page).toContain("showForm?<><X aria-hidden=\"true\"/> Tutup Form</>");
  expect(page).toContain("<><Plus aria-hidden=\"true\"/> Tambah");
  expect(page).not.toContain('<Plus aria-hidden="true"/> {showForm?');
  expect(page).toContain("{owner&&!selected&&<Button");
  expect(page).toContain('if(showForm){reset();return;}');
  expect(page).toContain('onClick={reset}>Batal Mengubah');
  expect(page).toContain("rpc('upsert_finance_bank_account'");
  expect(page).toContain('verifiedBankRow');
});

test('AlloBank and Mandiri both use identical 3D square logo frames',()=>{
  expect(page).toContain('owner-account-mark--allo');
  expect(page).toContain('owner-account-mark--mandiri');
  expect(page).toContain('/assets/banks/allobank-official-96.webp');
  expect(page).toContain('/assets/banks/mandiri-bingkai-putih-144.png');
  expect(page).toContain('<span className="owner-account-brand">{displayName}</span>');
  expect(page).not.toContain('owner-account-allo-logo');
  expect(styles).toContain('.owner-account-mark--allo');
  expect(styles).toContain('.owner-account-mark--mandiri');
  expect(styles).toContain('--provider-from:#0e2b5c');
  expect(styles).toContain('border-bottom:2px solid #ffcd18');
  expect(styles).toContain('.owner-account-mark img');
  expect(styles).toContain('prefers-reduced-motion:reduce');
  expect(page).not.toContain('0083815253');
});
