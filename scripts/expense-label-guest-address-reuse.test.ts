import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { displayExpenseOptionName, splitExpenseNote } from '../src/lib/finance-expense-display';
import { formatGuestWhatsAppInput, guestWhatsAppCanonical, isValidGuestWhatsApp } from '../src/lib/guest-entry-format';
import { findSameGuest, canonicalIndonesianWhatsApp } from '../src/lib/guest-search';

const aliases=[
  {option_id:'old-prive',kind:'jenis' as const,old_name:'Prive'},
  {option_id:'old-prive',kind:'jenis' as const,old_name:'Pribadi Lama'},
  {option_id:'old-abang',kind:'keperluan' as const,old_name:'Abang'},
];
const options=[
  {id:'old-prive',kind:'jenis',name:'Pribadi'},
  {id:'old-abang',kind:'keperluan',name:'Abang Baru'},
];

test('An Owner option rename updates the readable history label without changing old finance rows',()=>{
  const original={category:'Prive',note:'Abang — Teh kotak dan jajan',amount:11000};
  expect(displayExpenseOptionName('jenis',original.category,options,aliases)).toBe('Pribadi');
  expect(displayExpenseOptionName('keperluan',splitExpenseNote(original.note).keperluan,options,aliases)).toBe('Abang Baru');
  expect(original).toEqual({category:'Prive',note:'Abang — Teh kotak dan jajan',amount:11000});
});
test('Case-only edits reflect immediately; unrelated labels and deleted option aliases remain literal',()=>{
  expect(displayExpenseOptionName('jenis','Prive',[{id:'p',kind:'jenis',name:'PRIVE'}],[])).toBe('PRIVE');
  expect(displayExpenseOptionName('jenis','Opex',options,aliases)).toBe('Opex');
  expect(displayExpenseOptionName('jenis','Prive',[],aliases)).toBe('Prive');
  expect(displayExpenseOptionName('jenis','Abang',options,aliases)).toBe('Abang');
});
test('WhatsApp copied with spaces and dashes becomes proper +62 input and one canonical identity',()=>{
  const pasted='+62 881-0264-14817';
  expect(formatGuestWhatsAppInput(pasted)).toBe('+62881026414817');
  expect(isValidGuestWhatsApp(formatGuestWhatsAppInput(pasted))).toBe(true);
  expect(guestWhatsAppCanonical(pasted)).toBe('0881026414817');
  expect(canonicalIndonesianWhatsApp(pasted)).toBe('62881026414817');
  expect(findSameGuest([{id:'existing',full_name:'Tamu',phone:'0881026414817',address:'Alamat lama'}],pasted)?.id).toBe('existing');
});
test('Check-in and Reservasi share phone normalization and preserve the new address in save payloads',()=>{
  const form=readFileSync('src/components/formulir-pemesanan.tsx','utf8');
  expect(form).toContain('formatGuestWhatsAppInput(event.target.value)');
  expect(form).toContain('maxLength={32} value={phone}');
  expect(form).toContain('value={address}');
  expect(form).toContain('<KelurahanAddressInput value={address} readOnly={Boolean(offer)}');
  expect(form).toContain("onChange={next=>{setAddress(next);setAddressEdited(true);setError('');}}");
  expect(form).toContain('_address: addressEdited ? formatGuestAddress(address) : address.trim()');
  expect(form).toContain('const normalizedAddress = addressEdited ? formatGuestAddress(address) : address.trim()');
  expect(form).not.toContain('const normalizedAddress = matchedGuest?.address ?? address.trim()');
  expect(form).not.toContain('readOnly={Boolean(offer || matchedGuest)} onChange={event => { setAddress');
  expect(form).toContain('if (!address.trim())');
  expect(form).toContain('setAddressEdited(true)');
  expect(form).toContain('setAddressEdited(false)');
  const addressInput=readFileSync('src/components/kelurahan-address-input.tsx','utf8');
  expect(addressInput).toContain('(onBlurValue ?? onChange)(formatGuestAddress(value))');
  expect(addressInput).toContain('if(!readOnly)');
  expect(addressInput).toContain('Cari kelurahan atau kecamatan');
  expect(addressInput).not.toContain('ci-kelurahan-helper');
  expect(form).toContain('create_reservation_offer');
  expect(form).toContain('createReservationCombined');
  expect(form).toContain("'create_reservation'");
});
test('Server uses a single guest identity, a conditional address-only UPDATE and existing audit trigger',()=>{
  const sql=readFileSync('drizzle/migrations/0017_expense_option_labels_and_guest_address.sql','utf8');
  expect(sql).toContain('reservation_offer_private.canonical_wa(g.phone)=normalized');
  expect(sql).toContain('UPDATE public.guests SET address=clean_address');
  expect(sql).toContain('WHERE id=guest AND address IS DISTINCT FROM clean_address');
  expect(sql).not.toContain('SET full_name=');
  expect(sql).not.toContain('SET phone=');
  expect(sql).not.toContain('DELETE FROM public.guests');
});
test('History aliases are append-only and Owner rename is atomic, not direct ledger edits',()=>{
  const sql=readFileSync('drizzle/migrations/0017_expense_option_labels_and_guest_address.sql','utf8');
  const opts=readFileSync('src/routes/daftar-pengeluaran.tsx','utf8');
  const list=readFileSync('src/components/riwayat-pengeluaran-keuangan.tsx','utf8');
  expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.finance_expense_option_aliases');
  expect(sql).toContain('CREATE OR REPLACE FUNCTION public.rename_finance_expense_option');
  expect(sql).toContain("public.has_role(auth.uid(),'owner'::public.app_role)");
  expect(sql).toContain('INSERT INTO public.finance_expense_option_aliases');
  expect(sql).not.toContain('UPDATE public.finance_expenses');
  expect(opts).toContain("rpc('rename_finance_expense_option'");
  expect(opts).not.toContain('tabel().update({ name })');
  expect(list).toContain("useTable('finance_expense_option_aliases', !isTraining)");
  expect(list).toContain('displayExpenseOptionName');
  expect(list).toContain('displayCategory(row.category)');
  expect(list).toContain('displayPurpose(row.note)');
});
