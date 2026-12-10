import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {latestGuestFormNote} from '../src/lib/guest-form-note';
import {
  filterKelurahanSuggestions,formatKelurahanSuggestion,
  formatKecamatanSuggestion,type KelurahanRow,
} from '../src/lib/kelurahan-suggestions';
import {formatGuestAddress} from '../src/lib/guest-entry-format';

const form=readFileSync('src/components/formulir-pemesanan.tsx','utf8');
const css=readFileSync('src/components/check-in-reference.css','utf8');
const expense=readFileSync('src/routes/index.tsx','utf8');
const addressSource=readFileSync('public/data/kelurahan/ATTRIBUTION.md','utf8');
const villageRows=JSON.parse(readFileSync('public/data/kelurahan/m.json','utf8')) as KelurahanRow[];

test('reservation has no undated Season badge and displays the new operational header',()=>{
  const header=form.slice(form.indexOf('{!savedNumber ? <div className="ci-header">'),form.indexOf('</div> : <div className="mb-4'));
  expect(header).toContain('OPERASIONAL / PERMINTAAN RESERVASI');
  expect(header).not.toContain('BATURADEN 25 HOMESTAY / PERMINTAAN RESERVASI');
  expect(header).toContain("mode === 'check_in' && dayModeReady");
  expect(form).toContain('const dayModeReady=Boolean(operatingDate)&&dayModeDate===operatingDate');
  expect(form).toContain("rpc('get_operational_day_mode'");
  expect(form).toContain('data-season={dayMode}');
  expect(header).not.toContain('aria-label="Tutup"');
});
test('direct check-in and reservation share Expense header typography, color and thin line',()=>{
  expect(form).toContain('className="ci-header-id"');
  expect(expense).toContain('<div className="ci-header">');
  expect(css).toContain('.checkin-reference.ci-uppercase .ci-header,\n.expense-reference .ci-header {');
  expect(css).toContain('background:var(--checkin-head);');
  expect(css).toContain('border-bottom:1px solid var(--checkin-border);');
  expect(css).toContain('.checkin-reference.ci-uppercase .ci-header h2,\n.expense-reference .ci-header h2');
  expect(css).toContain('.checkin-reference.ci-uppercase .ci-header-id,\n.expense-reference .ci-header-id');
  expect(css).toContain('font-size:clamp(26px,2.8vw,30px)');
});
test('check-in Season is centered vertically; no corner top badge on reservation',()=>{
  expect(css).toContain('.checkin-reference.ci-uppercase .ci-header .ci-header-season {');
  expect(css).toContain('top:50%;');
  expect(css).toContain('transform:translateY(-50%);');
  expect(css).toContain('.ci-header:has(.ci-header-season) .ci-header-title');
  expect(css).toContain('@media(max-width:420px)');
  expect(css).toContain('background:linear-gradient(150deg,#8954bf');
  expect(css).toContain('background:linear-gradient(150deg,#207868');
});
test('noncritical bottom explanatory text is smaller italic and normal weight',()=>{
  expect(css).toContain('.checkin-reference.ci-uppercase .ci-reminder,\n.expense-reference .ci-reminder {');
  expect(css).toContain('.checkin-reference.ci-offer .ci-reservation-note {');
  expect(css).toContain('font-style:italic;');
  expect(css).toContain('font-weight:500;');
  expect(css).toContain('font-size:12.5px;');
  expect(css).toContain('font-size:12px;');
  expect(css).not.toContain('.ci-notice {font-style:italic;');
});
test('extra guest price is plain dark text without a capsule, still inside the field',()=>{
  expect(form).toContain('<span id="tarif-tamu-tambahan" className="ci-extra-guest-unit">Rp. 50.000/Orang</span>');
  expect(form).toContain('aria-describedby="tarif-tamu-tambahan"');
  expect(form).toContain('setExtraGuests(event.target.value)');
  expect(css).toContain('.checkin-reference .ci-extra-guest-unit {');
  expect(css).toContain('color:#1f1b16;');
  expect(css).toContain('background:transparent;');
  expect(css).toContain('border:0;');
  expect(css).toContain('box-shadow:none;');
  expect(form).toContain('biayaTamuTambahan');
});
test('guest note field stays read-only, is guest-id-scoped and falls back to dash',()=>{
  expect(form).toContain("useTable('guest_notes', Boolean(noteGuestId), {");
  expect(form).toContain("column: 'guest_id', value: noteGuestId");
  expect(form).toContain('latestGuestFormNote(noteGuestId, guestNotes.rows');
  expect(form).toContain('guests.rows.find(guest => guest.id === noteGuestId)?.notes');
  expect(form).toContain('<Bidang label="Catatan"><div className="ci-guest-history-note" aria-readonly="true"');
  expect(form).not.toContain("rpc('b25_add_guest_categorized_note'");
  expect(css).toContain('min-height:55px;');
  expect(css).toContain('min-height:74px;');
  expect(css).toContain('.checkin-reference.ci-offer .ci-guest-history-note');
  expect(latestGuestFormNote('',[])).toBe('—');
  expect(latestGuestFormNote('tamu-1',[])).toBe('—');
  expect(latestGuestFormNote('tamu-1',[],'Catatan lama')).toBe('Catatan lama');
  const notes=[
    {id:'a',guest_id:'tamu-1',body:'RCP: siapkan tambahan handuk',created_at:'2026-12-01T00:00:00Z'},
    {id:'b',guest_id:'tamu-2',body:'CATATAN MILIK TAMU LAIN',created_at:'2026-12-10T00:00:00Z'},
    {id:'c',guest_id:'tamu-1',body:'HK: kamar perlu disiapkan lebih awal',created_at:'2026-12-09T00:00:00Z'},
  ];
  expect(latestGuestFormNote('tamu-1',notes)).toBe('HK: kamar perlu disiapkan lebih awal');
  expect(latestGuestFormNote('tamu-2',notes)).toBe('CATATAN MILIK TAMU LAIN');
  expect(latestGuestFormNote('tamu-3',notes)).toBe('—');
});
test('official Indonesian district and kelurahan suggestions use village → district → city',()=>{
  expect(addressSource).toContain('Kepmendagri 2025');
  expect(addressSource).toContain('83.746');
  expect(formatKelurahanSuggestion(['Mekar Jaya','Rancasari','Kota Bandung']))
    .toBe('Mekar Jaya, Rancasari, Kota Bandung');
  const suggestion=filterKelurahanSuggestions('Mekarjaya',villageRows);
  expect(suggestion[0]?.label).toBe('Mekar Jaya, Rancasari, Kota Bandung');
  expect(formatKecamatanSuggestion(['Soreang','Kabupaten Bandung']))
    .toBe('Kecamatan Soreang, Kabupaten Bandung');
  expect(formatGuestAddress(suggestion[0]!.label)).toBe('Mekar Jaya, Rancasari, Kota Bandung');
});
