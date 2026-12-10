import {test,expect} from 'bun:test';
import {readFileSync,statSync} from 'node:fs';
const route=readFileSync('src/routes/pengaturan-rekening-owner.tsx','utf8');
const index=readFileSync('src/routes/pengaturan.tsx','utf8');
const header=readFileSync('src/components/latar-header.tsx','utf8');
const css=readFileSync('src/components/owner-account-cards.css','utf8');
const policy=readFileSync('supabase/pending/20261211_owner_bank_accounts_inspector_read_only.sql','utf8');
const rollback=readFileSync('supabase/rollback/20261211_owner_bank_accounts_inspector_read_only_rollback.sql','utf8');

test('Receptionist, Supervisor and Inspector discover payment destinations in Pengaturan, other staff do not',()=>{
  for(const role of ['receptionist','supervisor','inspector']){
    expect(index).toContain('posisiKode === "'+role+'"');
    expect(route).toContain("posisiKode === '"+role+"'");
  }
  expect(index).toContain('Rekening Owner');
  expect(index).toContain('Rekening Pembayaran');
  expect(index).toContain('bolehLihatRekening');
  expect(route).toContain('const canReadAccounts = owner || staffReader;');
  expect(route).toContain("useTable('finance_bank_accounts', canReadAccounts)");
  expect(route).toContain('&& (owner || row.active)');
});

test('Only Owner renders account mutation UI, all staff have read-only cards',()=>{
  expect(route).toContain('{owner&&!selected&&<Button');
  expect(route).toContain('{owner&&showForm&&<section');
  expect(route).toContain('canManage={owner}');
  expect(route).toContain('{canManage&&<footer className="owner-account-card-actions">');
  expect(route).toContain("if (!owner || busy || banks.loading || !!banks.error) return;");
  expect(route).toContain("rpc('upsert_finance_bank_account'");
  expect(route).toContain('verifiedBankRow');
  expect(route).toContain('matchesOwnerBankReadback');
  expect(route).not.toContain('service_role');
});

test('AlloBank framed mark and Mandiri official navy-yellow identity',()=>{
  expect(route).toContain('isAlloBank?<img src="/assets/banks/allobank-official-96.webp"');
  expect(route).toContain('owner-account-mark--allo');
  expect(route).toContain('owner-account-mark--mandiri');
  expect(route).toContain('/assets/banks/mandiri-owner-96.webp');
  expect(route).toContain('<span className="owner-account-brand">{displayName}</span>');
  expect(css).toContain('--provider-from:#0e2b5c');
  expect(css).toContain('border-bottom:2px solid #ffcd18');
  expect(css).toContain('.owner-account-mark--allo');
  for(const asset of ['allobank-official-96.webp','mandiri-official-mark-96.webp',
    'mandiri-owner-96.webp','bca-owner-96.webp','danamon-owner-96.webp']){
    const path='public/assets/banks/'+asset;
    expect(statSync(path).size).toBeLessThan(10000);
    expect(readFileSync(path).subarray(0,4).toString('ascii')).toBe('RIFF');
  }
});

test('Pengaturan root and child routes share identical scenic backdrop + focal point',()=>{
  const list=[
    '/pengaturan','/pengaturan-rekening-owner','/pengaturan-profil-homestay',
    '/pengaturan-manajemen-kamar','/pengaturan-template-whatsapp',
    '/pengaturan-keamanan','/pengaturan-keuangan','/pengaturan-metode-pembayaran',
    '/paket','/tipe-kamar','/daftar-pengeluaran'
  ];
  const expected="tema: 'pendopo', gambar: pengaturan, posisi: 'object-[60%_45%] lg:object-[50%_45%]'";
  for(const path of list){
    const escaped=path.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    expect(header).toMatch(new RegExp("'"+escaped+"': \\{ "+expected.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+" \\}"));
  }
});

test('Inspector RLS proposal is SELECT-only, active-only, scoped to active employees, and not auto-deployed',()=>{
  expect(policy).toContain('finance_bank_accounts_inspector_active_read');
  expect(policy).toContain('FOR SELECT');
  expect(policy).toContain('TO authenticated');
  expect(policy).toContain('active IS TRUE');
  expect(policy).toContain("'inspector'::public.employee_position");
  expect(policy).toContain('public.has_employee_position(');
  expect(policy).not.toMatch(/\bGRANT\s+(INSERT|UPDATE|DELETE)\b/i);
  expect(policy).not.toMatch(/\bCREATE\s+OR\s+REPLACE\s+FUNCTION\b/i);
  expect(rollback).toContain('DROP POLICY IF EXISTS finance_bank_accounts_inspector_active_read');
});
