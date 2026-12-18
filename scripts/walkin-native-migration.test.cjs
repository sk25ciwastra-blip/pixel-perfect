const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const src='supabase/pending/walkin_limited_duration_REVIEW_ONLY.sql';
const tracked='drizzle/migrations/0030_limited_walkin.sql';
const read=(p)=>fs.readFileSync(p,'utf8');

test('0030 tracks reviewed Walk-in SQL exactly, with native transactional boundaries and disabled default',()=>{
  const review=read(src).replace(/^begin;\r?\n/m,'').replace(/^commit;\s*$/m,'').replace(/^-- REVIEW ONLY: no automatic migration; activation remains false\./,'-- Tracked transactional migration; activation remains false.').trimEnd();
  const native=read(tracked);
  assert.equal(native.replace(/\n--> statement-breakpoint/g,'').trimEnd(),review);
  const statements=native.split('--> statement-breakpoint').filter(x=>x.trim());
  assert.equal(statements.length,28);
  assert.match(native,/insert into b25_limited_walkin\.config values\(true,false\);/);
  assert.match(native,/alter table b25_limited_walkin\.quotes enable row level security/);
  assert.match(native,/revoke all on all tables in schema b25_limited_walkin from public,anon,authenticated/);
  assert.doesNotMatch(native,/^\s*(BEGIN|COMMIT)\s*;\s*$/im); // no inner transaction commands
  assert.doesNotMatch(native,/update b25_limited_walkin\.config set enabled\s*=\s*true/i);
});

test('native journal appends the reviewed migration without rewriting existing indices or POS58/PIN entries',()=>{
  const journal=JSON.parse(read('drizzle/migrations/meta/_journal.json'));
  journal.entries.forEach((e,i)=>{assert.equal(e.idx,i);if(i)assert.ok(e.when>journal.entries[i-1].when);});
  assert.equal(journal.entries[28].tag,'0028_pos58_live_compatibility');
  assert.equal(journal.entries[29].tag,'0029_owner_checkout_pin');
  assert.deepEqual(journal.entries.filter(e=>e.tag==='0030_limited_walkin').map(e=>({idx:e.idx,breakpoints:e.breakpoints})),[{idx:30,breakpoints:true}]);
});
