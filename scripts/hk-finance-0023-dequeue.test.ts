import {test,expect} from 'bun:test';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const p='drizzle/migrations/';
const archive='supabase/pending/finance_0023_archive/';
test('applied Drizzle journal entries 0000-0022 preserved; obsolete finance 0023 remains dequeued; PDF entries retain original positions',()=>{
  const j=JSON.parse(readFileSync(p+'meta/_journal.json','utf8'));
  expect(j.entries.length).toBeGreaterThanOrEqual(25);
  expect(j.entries[23]).toMatchObject({idx:23,tag:'0023_payment_confirmation_charge_context'});
  expect(j.entries[24]).toMatchObject({idx:24,tag:'0024_payment_confirmation_staff_names'});
  const receiptMigration=readFileSync(p+'0023_payment_confirmation_charge_context.sql','utf8');
  expect(receiptMigration).toContain('read_payment_confirmation_refunds(uuid)');
  expect(receiptMigration).not.toMatch(/finance_clos|settlement|carry_forward|deposit_approv/i);
  expect(j.entries.map((e:{idx:number})=>e.idx)).toEqual(Array.from({length:j.entries.length},(_,i)=>i));
  expect(j.entries[22].tag).toBe('0022_activate_pending_expense_and_booking_audits');
  expect(existsSync(p+'0023_closing_mandatory_setor_legacy_carry_owner.sql')).toBe(false);
  expect(existsSync(p+'meta/0023_snapshot.json')).toBe(false);
});
test('finance 0023 SQL, snapshot and journal entry are preserved off-queue',()=>{
  const sql=readFileSync(archive+'0023_closing_mandatory_setor_legacy_carry_owner.sql');
  const snapshot=readFileSync(archive+'0023_snapshot.json','utf8');
  const entry=JSON.parse(readFileSync(archive+'journal_entry_idx23.json','utf8'));
  expect(sql.length).toBeGreaterThan(17000);
  expect(createHash('sha1').update('blob '+sql.length+String.fromCharCode(0)).update(sql).digest('hex')).toBe('77ca97108200f6763cf6787307cf5a507db015f0');
  expect(JSON.parse(snapshot)).toBeTruthy();
  expect(entry).toMatchObject({idx:23,tag:'0023_closing_mandatory_setor_legacy_carry_owner'});
});
