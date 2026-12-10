import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
const route=readFileSync('src/routes/pengaturan-rekening-owner.tsx','utf8');
const bankCss=readFileSync('src/components/owner-account-cards.css','utf8');
const form=readFileSync('src/components/formulir-pemesanan.tsx','utf8');
const formCss=readFileSync('src/components/check-in-reference.css','utf8');

test('owner account premium presentation keeps tabs, CRUD and readback intact',()=>{
  expect(route).toContain('role="tablist"');
  expect(route).toContain("viewChannel==='bank'");
  expect(route).toContain("viewChannel==='ewallet'");
  expect(route).toContain("rpc('upsert_finance_bank_account'");
  expect(route).toContain('verifiedBankRow');
  expect(route).toContain('matchesOwnerBankReadback');
  expect(route).toContain('navigator.clipboard.writeText(bank.account_number)');
  expect(route).toContain('providerDomains');
  expect(route).toContain('referrerPolicy="no-referrer"');
  expect(route).not.toContain('0083815253'); // real numbers are never hard-coded in cards
  for (const institution of ['bca','bni','bri','mandiri','danamon','allobank','superbank','dana','ovo','gopay']) {
    expect(bankCss).toContain('data-provider="'+institution+'"');
  }
  expect(bankCss).toContain('prefers-reduced-motion:reduce');
});
test('check-in and reservasi stay functional but present all-caps without technical paragraph',()=>{
  expect(form).toContain('checkin-reference ci-uppercase');
  expect(form).toContain('KelurahanAddressInput');
  expect(form).toContain("rpc('get_operational_day_mode'");
  expect(form).toContain('selectedPackageUnavailable');
  expect(form).toContain('setExtraGuests(event.target.value)');
  expect(form).not.toContain('Kamar dan paket hanya ditampilkan jika sesuai jam operasional');
  expect(form).not.toContain('Validasi akhir dilakukan oleh server saat menyimpan.');
  expect(formCss).toContain('.checkin-reference.ci-uppercase');
  expect(formCss).toContain('text-transform:uppercase');
  expect(formCss).toContain('.ci-kelurahan-options');
});
