import {expect,test} from 'bun:test';
import {readFileSync,statSync} from 'node:fs';
import {
  filterKelurahanSuggestions,filterKecamatanSuggestions,combineAddressSuggestions,
  formatKecamatanSuggestion,kelurahanIndexFile,
  type KelurahanRow,type KecamatanRow,
} from '../src/lib/kelurahan-suggestions';

const form=readFileSync('src/components/formulir-pemesanan.tsx','utf8');
const address=readFileSync('src/components/kelurahan-address-input.tsx','utf8');
const css=readFileSync('src/components/check-in-reference.css','utf8');
const expense=readFileSync('src/routes/index.tsx','utf8');
const card=readFileSync('src/routes/pengaturan-rekening-owner.tsx','utf8');
const cardCss=readFileSync('src/components/owner-account-cards.css','utf8');
const lib=readFileSync('src/lib/kelurahan-suggestions.ts','utf8');
const districts=JSON.parse(readFileSync('public/data/kelurahan/kecamatan-index.json','utf8')) as KecamatanRow[];
const villages=JSON.parse(readFileSync('public/data/kelurahan/m.json','utf8')) as KelurahanRow[];

test('Bandung kelurahan and kecamatan have priority without discarding national search',()=>{
  expect(districts.length).toBeGreaterThan(7000);
  expect(kelurahanIndexFile('Kecamatan Rancasari')).toBe('r');
  expect(filterKecamatanSuggestions('Rancasari',districts)[0]?.label)
    .toBe('Kecamatan Rancasari, Kota Bandung');
  expect(filterKecamatanSuggestions('Soreang',districts)[0]?.label)
    .toBe('Kecamatan Soreang, Kabupaten Bandung');
  expect(filterKecamatanSuggestions('Cicendo',districts)[0]?.label)
    .toBe('Kecamatan Cicendo, Kota Bandung');
  expect(formatKecamatanSuggestion(['Soreang','Kabupaten Bandung']))
    .toBe('Kecamatan Soreang, Kabupaten Bandung');
  const m=filterKelurahanSuggestions('Mekarjaya',villages);
  expect(m[0]?.label).toBe('Mekar Jaya, Rancasari, Kota Bandung');
  const mixed=combineAddressSuggestions('Soreang',[],filterKecamatanSuggestions('Soreang',districts));
  expect(mixed[0]?.city).toBe('Kabupaten Bandung');
  expect(lib).toContain("fetch('/data/kelurahan/kecamatan-index.json'");
  expect(lib).not.toContain('nominatim.openstreetmap');
});
test('guest address input offers suggestions without noisy source or helper text',()=>{
  expect(address).toContain('findKelurahan(value)');
  expect(address).toContain('Cari kelurahan atau kecamatan');
  expect(address).toContain('role="combobox"');
  expect(address).toContain('onKeyDown={keyDown}');
  expect(address).not.toContain('ci-kelurahan-helper');
  expect(address).not.toContain('Data wilayah</a>');
  expect(statSync('public/data/kelurahan/ATTRIBUTION.md').size).toBeGreaterThan(100);
});

test('Season only appears for a verified direct check-in, not an undated reservation',()=>{
  expect(form).toContain('className="ci-header-season"');
  expect(form).toContain("mode === 'check_in' && dayModeReady");
  expect(form).toContain('const dayModeReady=Boolean(operatingDate)&&dayModeDate===operatingDate');
  expect(form).toContain("rpc('get_operational_day_mode'");
  expect(form).not.toContain('<Bidang label="Season">');
  expect(css).toContain('.ci-header-season');
  expect(form).toContain('data-season={dayMode}');
  const header=form.slice(form.indexOf('{!savedNumber ? <div className="ci-header">'),form.indexOf('</div> : <div className="mb-4'));
  expect(header).not.toContain('aria-label="Tutup"');
  expect(form).toContain('>Batal</Button>');
});
test('extra guest price is inside its numeric field without changing backend charge logic',()=>{
  expect(form).toContain('className="ci-extra-guest-unit"');
  expect(form).toContain('Rp. 50.000/Orang');
  expect(form).toContain('aria-describedby="tarif-tamu-tambahan"');
  expect(form).toContain('setExtraGuests(event.target.value)');
  expect(form).toContain('biayaTamuTambahan');
  expect(css).toContain('.ci-extra-guest-unit');
  expect(form).not.toContain('<small>Rp50.000/orang</small>');
});
test('reservation removes duplicate top banner while preserving bottom notice and quote rules',()=>{
  expect(form).toContain('ci-uppercase ci-offer');
  expect(form).not.toContain('Reservasi menunggu pembayaran</strong>');
  expect(form).not.toContain('Kamar belum terkunci sebelum pembayaran berhasil diverifikasi. Setelah disimpan');
  expect(form).toContain('ci-reservation-note');
  expect(form).toContain('Minimum DP');
  expect(form).toContain('quoteMinimumDp');
  expect(css).toContain('.checkin-reference.ci-offer .ci-form');
  expect(css).toContain('.checkin-reference.ci-offer .ci-footer');
});
test('check-in, reservasi, and expense use larger premium sans-serif legible type',()=>{
  expect(css).toContain('"Plus Jakarta Sans"');
  expect(css).toContain('.expense-reference .ci-pane label > span:first-child');
  expect(css).toContain('font-size:13.5px');
  expect(css).toContain('font-size:14.5px');
  expect(expense).toContain('const judulLabel = "ci-operational-label"');
  expect(expense).toContain('const kelasLabel = "ci-operational-field"');
  expect(css).toContain('box-shadow:inset 0 2px 4px');
});
test('BCA and Mandiri use current Owner-provided logos in 3D frames',()=>{
  for(const name of ['bca-bingkai-putih-144.png','mandiri-bingkai-putih-144.png']){
    const file='public/assets/banks/'+name;
    expect(statSync(file).size).toBeGreaterThan(250);
    expect(readFileSync(file).toString('hex',0,8)).toBe('89504e470d0a1a0a');
    expect(card).toContain('/assets/banks/'+name);
  }
  expect(cardCss).toContain('.owner-account-mark--bca');
  expect(cardCss).toContain('.owner-account-mark--mandiri');
  expect(card).toContain('canManage={owner}');
});
