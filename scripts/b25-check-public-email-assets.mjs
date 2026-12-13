// Read-only release gate. No login, credentials, sends or writes.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const origin='https://raw.githubusercontent.com/sk25ciwastra-blip/baturaden25-public-assets/47305d91e3b42e25997fd9d7ed790798037f9144/email/';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
let failed=false;
for(const name of ['b25-management-sticker-170.png','b25-daily-weekly-sticker-180.png']){
 try {
  const expected=await readFile(new URL('../public/assets/email/'+name,import.meta.url));
  const response=await fetch(origin+name,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{'cache-control':'no-cache'}});
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-type')??'',/^image\/png(?:;|$)/i);
  const received=Buffer.from(await response.arrayBuffer());
  assert.equal(received.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(hash(received),hash(expected),'Published asset bytes differ from source');
  console.log('PASS '+name+' anonymous HTTPS PNG exact bytes');
 } catch (error) {
  failed=true; console.error('BLOCKED '+name+' — '+(error instanceof Error ? error.message : 'request failed'));
 }
}
if(failed)process.exitCode=1;
