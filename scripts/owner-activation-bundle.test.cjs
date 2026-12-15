const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const crypto=require('node:crypto');
const root='supabase/owner-activation/review-bundle/';const m=JSON.parse(fs.readFileSync(root+'manifest.json','utf8'));
test('review bundle pins exact source bytes, not rewritten SQL',()=>{
 assert.equal(m.state,'REVIEW_ONLY_NO_GO');assert.equal(m.items.length,6);
 for(const x of m.items){
  const b=fs.readFileSync(root+x.file);
  const sha=crypto.createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex');
  assert.equal(sha,x.gitBlobSha,x.name);
 }
 assert.deepEqual(m.items.map(x=>x.item),['+1','06','03','04','02','01']);
 assert.deepEqual(m.nonSql.map(x=>x.item),['05','07']);
 const journal=JSON.parse(fs.readFileSync('drizzle/migrations/meta/_journal.json','utf8'));
 assert.equal(journal.entries.length,31);
 assert.equal(journal.entries[24].tag,'0024_payment_confirmation_staff_names');
 assert.equal(new Set(m.items.map(x=>x.proposed)).size,6);
});
test('no activation statements for gated functions',()=>{
 const hk=fs.readFileSync(root+m.items[2].file,'utf8');
 const walk=fs.readFileSync(root+m.items[4].file,'utf8');
 assert.doesNotMatch(hk,/UPDATE\s+public\.hk_linen_policy_config\s+SET\s+enforce_ready\s*=\s*true/i);
 assert.doesNotMatch(walk,/UPDATE\s+b25_limited_walkin\.config\s+SET\s+enabled\s*=\s*true/i);
 assert.match(walk,/insert into b25_limited_walkin\.config values\(true,false\)/i);
});

test('all 23 historically applied Drizzle files equal observed LIVE SHA256 and timestamps',()=>{
 const l=JSON.parse(fs.readFileSync(root+'live-ledger-baseline.json','utf8'));
 const j=JSON.parse(fs.readFileSync('drizzle/migrations/meta/_journal.json','utf8'));
 assert.equal(l.entries.length,23);
 for(const [i,e] of l.entries.entries()){
  const recorded=j.entries[i];
  assert.equal(recorded.when,e.created_at,recorded.tag);
  const b=fs.readFileSync('drizzle/migrations/'+recorded.tag+'.sql');
  assert.equal(crypto.createHash('sha256').update(b).digest('hex'),e.hash,recorded.tag);
 }
 const fixed=fs.readFileSync('drizzle/migrations/0015_finance_auto_deposit_final_snapshot.sql');
 assert.equal(fixed.at(-1),10);
 assert.equal(crypto.createHash('sha256').update(fixed.subarray(0,-1)).digest('hex'),l.sourceCorrection.oldSha256);
});

test('registered 0025–0029 match reviewed SQL except outer transaction envelope',()=>{
 const j=JSON.parse(fs.readFileSync('drizzle/migrations/meta/_journal.json','utf8'));
 const tags=["0025_housekeeping_source_transfer","0026_housekeeping_linen_72h","0027_closing_mandatory_setor","0028_limited_walkin","0029_pos58_live_compatibility"];
 assert.deepEqual(j.entries.slice(25,30).map(e=>e.tag),tags);
 for(let i=0;i<tags.length;i++){
  const file=m.items[i+1].file;
  const source=fs.readFileSync(root+file,'utf8');
  const normalized=source.replace(/^(?:begin|commit);[ \t]*\r?\n/gim,'');
  const prefix="-- DRAFT RELEASE CANDIDATE: only execute with supported transactional migration runner.\n-- Source: "+file+"; outer transaction boundaries owned by runner.\nSET LOCAL lock_timeout = '5s';\nSET LOCAL statement_timeout = '60s';\n";
  const result=fs.readFileSync('drizzle/migrations/'+tags[i]+'.sql','utf8');
  assert.equal(result,prefix+normalized,tags[i]);
  assert.doesNotMatch(result,/^(?:begin|commit|rollback);[ \t]*$/im);
  assert.equal(j.entries[i+25].idx,i+25);
  assert.ok(j.entries[i+25].when>j.entries[i+24].when);
 }
});

test('0030 matches reviewed Owner PIN SQL except runner-owned outer transaction',()=>{
 const j=JSON.parse(fs.readFileSync('drizzle/migrations/meta/_journal.json','utf8'));
 assert.equal(j.entries[30].tag,'0030_owner_checkout_pin');
 assert.ok(j.entries[30].when>j.entries[29].when);
 const source=fs.readFileSync('supabase/pending/owner_checkout_pin_REVIEW_ONLY.sql','utf8');
 assert.equal(fs.readFileSync('drizzle/migrations/0030_owner_checkout_pin.sql','utf8'),source.replace('\nBEGIN;\n','\n').replace(/\nCOMMIT;\s*$/,'\n'));
});
