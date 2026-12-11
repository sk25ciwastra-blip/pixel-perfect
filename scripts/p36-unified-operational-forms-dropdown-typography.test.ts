import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';

const form=readFileSync('src/components/formulir-pemesanan.tsx','utf8');
const expense=readFileSync('src/routes/index.tsx','utf8');
const styles=readFileSync('src/components/check-in-reference.css','utf8');

test('check-in and reservasi reuse the same field component with 15.5px premium labels',()=>{
  expect(form).toContain('function Bidang(');
  expect(form).toContain('ci-operational-field');
  expect(form).toContain('<span className="ci-operational-label">{label}</span>');
  expect(styles).toContain('label.ci-operational-field > .ci-operational-label');
  expect(styles).toContain('font-size:15.5px;');
  expect(styles).toContain('font-weight:800;');
  expect(styles).toContain('grid-template-columns:156px minmax(0,1fr)');
  expect(styles).toContain('min-height:42px;');
  expect(styles).toContain('text-transform:none;');
});

test('empty room type/room/package shows helpful closed text, not a selectable menu row',()=>{
  const options=[
    'Pilih kamar tersedia',
    'Pilih nomor kamar tersedia',
    'Pilih paket sesuai waktu',
  ];
  for(const label of options){
    expect(form).toContain('<option value="" disabled hidden>'+label+'</option>');
    expect(form).not.toContain('<option value="">'+label+'</option>');
  }
  expect((form.match(/<option value="" disabled hidden>/g)||[]).length).toBe(3);
  expect(form).toContain('data-placeholder={!activeTypeId}');
  expect(form).toContain('data-placeholder={!roomId}');
  expect(form).toContain('data-placeholder={!packageId}');
  expect(form).toContain('typesWithRooms.map');
  expect(form).toContain('roomsOfType.map');
  expect(form).toContain('paketUrut.map');
  expect(form).toContain('<PremiumSelect aria-label="Tipe Kamar" required');
  expect(form).toContain('selectedPackageUnavailable');
});

test('pengeluaran has the same label/input typography and hidden dropdown hints',()=>{
  expect(expense).toContain('const kelasLabel = "ci-operational-field"');
  expect(expense).toContain('const judulLabel = "ci-operational-label"');
  expect(expense).toContain('<option value="" disabled hidden>{!daftarSiap');
  expect(expense).toContain('data-placeholder={!nilai}');
  expect(expense).toContain('daftar.map((o) => <option');
  expect(expense).toContain('kosong="Pilih jenis"');
  expect(expense).toContain('kosong="Pilih keperluan"');
  expect(styles).toContain(':is(.checkin-reference.ci-uppercase,.expense-reference)');
  expect(styles).toContain('font-family:var(--font-sans);');
  expect(styles).toContain('.ci-operational-select[data-placeholder="true"]');
  expect(styles).toContain('option:not([hidden])');
  expect(styles).toContain('@media(max-width:700px)');
});

test('operational business rules and premium form identities remain unchanged',()=>{
  expect(form).toContain('ci-uppercase ci-offer');
  expect(form).toContain('mode===\'check_in\'');
  expect(form).toContain("rpc('get_operational_day_mode'");
  expect(form).toContain('setExtraGuests(event.target.value)');
  expect(form).toContain('ci-extra-guest-unit');
  expect(form).toContain('dayModeReady');
  expect(form).toContain('selectedRoomUnavailable');
  expect(expense).toContain('record_finance_expense');
  expect(expense).toContain('_amount: Number(nominal)');
  expect(expense).toContain('_method: "CASH"');
  expect(expense).toContain('onSubmit={kirim}');
  expect(styles).toContain('background:linear-gradient(150deg,#8954bf');
  expect(styles).toContain('background:linear-gradient(150deg,#207868');
});
