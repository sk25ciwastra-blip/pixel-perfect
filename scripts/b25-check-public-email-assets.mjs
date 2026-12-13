// Read-only release gate. No login, credentials, sends or writes.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const origin='https://app.baturaden25.com';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
let failed=false;
for(const name of ['b25-management-clean.png','b25-daily-weekly.png']){
 try {
  const expected=await readFile(new URL('../public/assets/email/'+name,import.meta.url));
  const response=await fetch(origin+'/assets/email/'+name,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{'cache-control':'no-cache'}});
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-type')??'',/^image\/png(?:;|$)/i);
  const received=Buffer.from(await response.arrayBuffer());
  assert.equal(received.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(hash(received),hash(expected),'Published asset bytes differ from source');
  console.log('PASS '+name+' anonymous HTTPS PNG exact bytes');
 } catch {
  failed=true; console.error('BLOCKED '+name+' — anonymous image request or integrity check failed');
 }
}
if(failed)process.exitCode=1;
