import {test,expect} from 'bun:test';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const p='drizzle/migrations/';
const archive='supabase/pending/finance_0023_archive/';
test('applied Drizzle journal entries 0000-0022 preserved; finance 0023 stays dequeued',()=>{
  const j=JSON.parse(readFileSync(p+'meta/_journal.json','utf8'));
  expect(j.entries).toHaveLength(24);
  expect(j.entries.map((e:{idx:number})=>e.idx)).toEqual(Array.from({length:24},(_,i)=>i));
  expect(j.entries[22].tag).toBe('0022_activate_pending_expense_and_booking_audits');
  expect(existsSync(p+'0023_closing_mandatory_setor_legacy_carry_owner.sql')).toBe(false);
  expect(j.entries[23]).toMatchObject({idx:23,tag:'0023_housekeeping_linen_72h'});
  const prev=JSON.parse(readFileSync(p+'meta/0022_snapshot.json','utf8'));
  const next=JSON.parse(readFileSync(p+'meta/0023_snapshot.json','utf8'));
  expect(next.prevId).toBe(prev.id);
  expect(next.id).not.toBe(prev.id);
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

test('tracked linen SQL is the reviewed payload without its outer transaction wrapper',()=>{
  const reviewed=readFileSync('supabase/pending/20261210_housekeeping_sprei_72h_checklist_REVIEW_ONLY.sql','utf8');
  const tracked=readFileSync(p+'0023_housekeeping_linen_72h.sql','utf8');
  expect(tracked).toBe(reviewed.replace(/^BEGIN;\r?$/m,'').replace(/^COMMIT;\r?$/m,''));
  expect(tracked).toContain('VALUES(true,false)');
});
