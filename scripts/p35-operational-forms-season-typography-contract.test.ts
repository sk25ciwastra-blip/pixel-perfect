import {test,expect} from 'bun:test';
import {readFileSync} from 'node:fs';

const form=readFileSync('src/components/formulir-pemesanan.tsx','utf8');
const styles=readFileSync('src/components/check-in-reference.css','utf8');
const employee=readFileSync('src/components/tim-akses.css','utf8');
const employeeForm=readFileSync('src/components/form-karyawan.css','utf8');
const globalStyles=readFileSync('src/styles.css','utf8');

test('all operational forms reuse the same actual font tokens as Tim & Akses',()=>{
  expect(globalStyles).toContain('--font-sans: "Plus Jakarta Sans"');
  expect(employee).toContain('font-family: var(--font-sans)');
  expect(employeeForm).toContain('font-family: var(--font-sans)');
  expect(styles).toContain('.checkin-reference.ci-uppercase,');
  expect(styles).toContain('.expense-reference {');
  expect(styles).toContain('font-family:var(--font-sans)');
  expect(styles).toContain('font-size:14px');
  expect(styles).toContain('font-size:14.5px');
  expect(styles).toContain('font-weight:700');
});

test('only titles use uppercase; labels, entered guest names and option values remain normal case',()=>{
  expect(styles).toContain('.checkin-reference.ci-uppercase .ci-header h2,');
  expect(styles).toContain('text-transform:uppercase');
  expect(styles).toContain('.checkin-reference.ci-uppercase .ci-pane label > span:first-child,');
  expect(styles).toContain('text-transform:none');
  expect(styles).toContain('.checkin-reference.ci-uppercase .ci-pane select option,');
  expect(styles).toContain('.checkin-reference.ci-uppercase .ci-pane input::placeholder,');
  expect(styles).toContain('.expense-reference .ci-pane label > span:first-child');
  expect(styles).toContain('font-size:14px;');
  expect(styles).toContain('font-size:15px;');
});

test('empty dropdowns show collapsed hints that stay hidden from their opened option lists',()=>{
  const hints=form.match(/<option value="" disabled hidden>/g) ?? [];
  expect(hints.length).toBe(3);
  expect(form).toContain('<option value="" disabled hidden>Pilih kamar tersedia</option>');
  expect(form).toContain('<option value="" disabled hidden>Pilih nomor kamar tersedia</option>');
  expect(form).toContain('<option value="" disabled hidden>Pilih paket sesuai waktu</option>');
  expect(form).not.toContain('<option value="">—</option>');
  expect(form).not.toContain("activeTypeId?'Pilih kamar tersedia':'Pilih tipe kamar dahulu'");
  for(const label of ['Tipe Kamar','No. Kamar','Pilih Paket']) {
    expect(form).toContain('<Bidang label="'+label+'">');
  }
  for (const label of ['Tipe Kamar','No. Kamar','Pilih Paket']) {
    expect(form).toContain('<PremiumSelect aria-label="'+label+'" required');
  }
  const shared=readFileSync('src/components/premium-select.tsx','utf8');
  expect(shared).toContain('required={required ?? false}');
  expect(shared).toContain('!option.props.hidden');
  expect(form).toContain('value={packageId}');
  expect(form).toContain('selectedPackageUnavailable');
});

test('WEEKDAY emerald and WEEKEND royal-purple convey season in dark header',()=>{
  const header=form.slice(form.indexOf('{!savedNumber ? <div className="ci-header">'),form.indexOf('</div> : <div className="mb-4'));
  expect(header).toContain('className="ci-header-top"');
  expect(header).toContain('className="ci-header-season"');
  expect(header).toContain("mode === 'check_in' && dayModeReady");
  expect(header).toContain("data-season={dayMode}");
  expect(header).toContain("dayMode.toUpperCase()");
  expect(header).not.toContain('aria-label="Tutup"');
  expect(styles).toContain('.ci-header-season[data-season="weekend"]');
  expect(styles).toContain('background:linear-gradient(150deg,#8954bf');
  expect(styles).toContain('background:linear-gradient(150deg,#207868');
  expect(styles).toContain('.ci-header-season[data-season="pending"]');
  expect(form).toContain('role="status"');
  expect(form).toContain("rpc('get_operational_day_mode'");
  expect(form).not.toContain('<Bidang label="Season">');
});

test('Batal and Escape replace header X without closing native selects prematurely',()=>{
  expect(form).toContain('>Batal</Button>');
  expect(form).toContain("event.key !== 'Escape'");
  expect(form).toContain("target.tagName === 'SELECT'");
  expect(form).toContain("target.getAttribute('aria-expanded') === 'true'");
  expect(form).toContain('pending.current');
  expect(form).toContain('onClose();');
  expect(styles).toContain('@media(prefers-reduced-motion:reduce)');
});
