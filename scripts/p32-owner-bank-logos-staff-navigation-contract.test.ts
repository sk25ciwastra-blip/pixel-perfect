import {test, expect} from 'bun:test';
import {readFileSync, statSync} from 'node:fs';

const root=readFileSync('src/routes/__root.tsx','utf8');
const settings=readFileSync('src/routes/pengaturan.tsx','utf8');
const accounts=readFileSync('src/routes/pengaturan-rekening-owner.tsx','utf8');
const css=readFileSync('src/components/owner-account-cards.css','utf8');
const inspectorMigration=readFileSync(
  'supabase/migrations/20261211010000_finance_bank_inspector_active_read.sql','utf8');

test('access gate opens staff Owner-account link instead of sending them to Dashboard',()=>{
  const anchor="if (pathname === '/pengaturan-rekening-owner')";
  expect(root).toContain(anchor);
  const block=root.slice(root.indexOf(anchor),root.indexOf('switch (posisiKode)',root.indexOf(anchor)));
  expect(block).toContain("posisiKode === 'receptionist'");
  expect(block).toContain("posisiKode === 'supervisor'");
  expect(block).toContain("posisiKode === 'inspector'");
  expect(block).not.toContain("'housekeeping'");
  expect(block).not.toContain("'investor'");
  expect(settings).toContain('label: "Rekening Owner"');
  expect(settings).toContain('ke: "/pengaturan-rekening-owner"');
  expect(root).toContain("void navigate({ to: '/', replace: true })");
  expect(root.indexOf(anchor)).toBeLessThan(root.indexOf('switch (posisiKode)',root.indexOf(anchor)));
});

test('staff account view is read-only, Owner editing remains protected',()=>{
  expect(accounts).toContain('const canReadAccounts = owner || staffReader');
  expect(accounts).toContain('canManage={owner}');
  expect(accounts).toContain('{canManage&&<footer className="owner-account-card-actions">');
  expect(accounts).toContain('{owner&&!selected&&<Button');
  expect(accounts).toContain('{owner&&showForm&&<section');
  expect(accounts).toContain('&& (owner || row.active)');
  expect(accounts).toContain("if (!owner || busy || banks.loading || !!banks.error) return;");
});

test('all three Owner-provided logos are bundled and framed with bank names',()=>{
  for(const [key,source] of [
    ['isBca','bca-bingkai-putih-144.png'],
    ['isMandiri','mandiri-bingkai-putih-144.png'],
    ['isDanamon','danamon-owner-96.webp'],
  ] as const){
    expect(accounts).toContain(key);
    expect(accounts).toContain('/assets/banks/'+source);
    const path='public/assets/banks/'+source;
    const bytes=readFileSync(path);
    expect(statSync(path).size).toBeGreaterThan(300);
    expect(statSync(path).size).toBeLessThan(5000);
    if(source.endsWith('.png')) {
      expect(bytes.toString('hex',0,8)).toBe('89504e470d0a1a0a');
    } else if(source.endsWith('.svg')) {
      expect(bytes.toString('utf8')).toContain('<svg');
      expect(bytes.toString('utf8')).toContain('viewBox');
    } else {
      expect(bytes.toString('ascii',0,4)).toBe('RIFF');
      expect(bytes.toString('ascii',8,12)).toBe('WEBP');
    }
  }
  expect(accounts).toContain('<span className="owner-account-brand">{displayName}</span>');
  expect(css).toContain('.owner-account-mark--bca');
  expect(css).toContain('.owner-account-mark--danamon');
  expect(css).toContain('.owner-account-mark--mandiri');
});

test('bank card hierarchy stays readable on premium desktop and phone layouts',()=>{
  for(const className of [
    '.owner-account-card-head','.owner-account-brand','.owner-account-holder',
    '.owner-account-type-code','.owner-account-number','.owner-account-card-actions button'
  ]) expect(css).toContain(className);
  expect(css).toContain('font-variant-numeric:tabular-nums');
  expect(css).toContain('text-shadow:0 2px 3px');
  expect(css).toContain('@media(max-width:640px)');
  expect(css).toContain('prefers-reduced-motion:reduce');
});

test('Inspector can read active accounts only after server-side RLS migration',()=>{
  expect(inspectorMigration).toContain('CREATE POLICY finance_bank_accounts_inspector_active_read');
  expect(inspectorMigration).toContain('FOR SELECT');
  expect(inspectorMigration).toContain('active IS TRUE');
  expect(inspectorMigration).toContain("'inspector'::public.employee_position");
  expect(inspectorMigration).toContain('public.has_employee_position');
  for(const verb of ['INSERT','UPDATE','DELETE']) {
    expect(inspectorMigration).not.toContain('GRANT '+verb);
    expect(inspectorMigration).not.toContain('FOR '+verb);
  }
});
