import {test,expect} from 'bun:test';
import {readFileSync,readdirSync} from 'node:fs';
import {ownerAccountChannel,ownerAccountLogoKey,ownerBankCode} from '../src/lib/owner-account-channel';
import {filterKelurahanSuggestions,kelurahanIndexFile,formatKelurahanSuggestion,type KelurahanRow} from '../src/lib/kelurahan-suggestions';
const form=readFileSync('src/components/formulir-pemesanan.tsx','utf8');
const bank=readFileSync('src/routes/pengaturan-rekening-owner.tsx','utf8');
const address=readFileSync('src/components/kelurahan-address-input.tsx','utf8');

test('bank vs e-wallet separation persists through existing logo_key, no schema rewrite',()=>{
  expect(ownerAccountChannel('SeaBank','')).toBe('bank');
  expect(ownerAccountChannel('DANA','')).toBe('ewallet');
  expect(ownerAccountChannel('OVO','')).toBe('ewallet');
  expect(ownerAccountChannel('BCA','')).toBe('bank');
  expect(ownerAccountChannel('BNI','ewallet:bni')).toBe('ewallet');
  expect(ownerAccountChannel('OVO','bank:ovo')).toBe('bank');
  expect(ownerAccountLogoKey('ewallet','GoPay','')).toBe('ewallet:gopay');
  expect(ownerAccountLogoKey('bank','BCA','bank:bni')).toBe('bank:bca');
  expect(ownerAccountLogoKey('bank','BCA','legacy-bca')).toBe('legacy-bca');
  expect(ownerBankCode('BCA')).toBe('014');
  expect(ownerBankCode('SeaBank')).toBe('535');
});
test('Owner-only account actions still use audited upsert RPC and readback',()=>{
  expect(bank).toContain("posisiKode === 'owner' && !training.is_training");
  expect(bank).toContain("rpc('upsert_finance_bank_account'");
  expect(bank).toContain('verifiedBankRow');
  expect(bank).toContain('matchesOwnerBankReadback');
  expect(bank).toContain('Rekening Bank');
  expect(bank).toContain('E-Wallet');
  expect(bank).toContain('owner-accounts-grid');
  expect(bank).toContain('ownerAccountLogoKey(channel,name');
  expect(bank).toContain("ownerAccountChannel(row.bank_name,row.logo_key)==='ewallet'");
  expect(bank).toContain("ownerAccountChannel(row.bank_name,row.logo_key)==='bank'");
});
test('Kelurahan suggestion index is nationwide and keeps official Mekar Jaya, Rancasari, Kota Bandung',()=>{
  const files=readdirSync('public/data/kelurahan').filter(f=>f.endsWith('.json'));
  expect(files.length).toBeGreaterThanOrEqual(24);
  expect(kelurahanIndexFile('Mekarjaya')).toBe('m');
  const m=JSON.parse(readFileSync('public/data/kelurahan/m.json','utf8')) as KelurahanRow[];
  const results=filterKelurahanSuggestions('Mekarjaya',m);
  expect(results.length).toBeGreaterThan(0);
  expect(results[0].label).toBe('Mekar Jaya, Rancasari, Kota Bandung');
  expect(formatKelurahanSuggestion(['Mekar Jaya','Rancasari','Kota Bandung']))
    .toBe('Mekar Jaya, Rancasari, Kota Bandung');
  expect(address).toContain('Cari kelurahan atau kecamatan');
  expect(address).not.toContain('ci-kelurahan-helper');
  expect(address).toContain('findKelurahan(value)');
  expect(address).toContain('onKeyDown={keyDown}');
  expect(address).not.toContain('nominatim.openstreetmap');
});
test('P28 form labels, official Season and single-interval inventory filters',()=>{
  for(const key of ['No. WhatsApp','Nama Lengkap','No. Kamar',
    'ci-header-season','Tamu Tambahan','Rp. 50.000/Orang','KelurahanAddressInput',
    'hasBookablePackage','packageStayWindow','isRoomAvailableForSlot']){
    expect(form).toContain(key);
  }
  expect(form).toContain("rpc('get_operational_day_mode'");
  expect(form).toContain("setDayModeDate(operationalDate)");
  expect(form).toContain('dayModeReady');
  expect(form).toContain('selectedPackageUnavailable');
  expect(form).not.toContain('TAMU TAMBAHAN (RP. 50.000/ORANG)');
  expect(form).not.toContain('<Bidang label="Nomor Kamar">');
  expect(form).not.toContain('Harga Kamar (${dayMode');
  expect(form).toContain('if (selectedRoomUnavailable||selectedPackageUnavailable');
});
