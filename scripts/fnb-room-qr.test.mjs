import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {defaultParseSearch,defaultStringifySearch} from '@tanstack/react-router';
import {permanentRoomQrLink,permanentGeneralQrLink,roomQrMatrix,normalizeGuestQrSearch} from '../src/lib/fnb-room-qr.ts';
const require=createRequire(import.meta.url);
const jsQR=require(require.resolve('jsqr',{paths:[resolve('node_modules/.fnb-test-tools')]}));
const uuid='12345678-1234-4321-9876-123456789abc';
const canonical=permanentRoomQrLink(uuid);
assert.equal(canonical,'https://app.baturaden25.com/pesan-dapur?room='+uuid);
assert.equal(new URL(permanentRoomQrLink('x&room=other')).searchParams.get('room'),'x&room=other');
assert.equal(permanentGeneralQrLink(),'https://app.baturaden25.com/pesan-dapur?general=1');
for(const value of [canonical,permanentGeneralQrLink(),'https://baturaden.example/pesan-dapur?room=12345678-1234-4321-9876-123456789abc','https://example.org/pesan-dapur?room=ffffffff-ffff-ffff-ffff-ffffffffffff','x'.repeat(192)]){
 const matrix=roomQrMatrix(value);assert.equal(matrix.length,49);
 const scale=6, width=(49+8)*scale, pixels=new Uint8ClampedArray(width*width*4).fill(255);
 for(let y=0;y<49;y++)for(let x=0;x<49;x++)if(matrix[y][x])for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){const p=(((y+4)*scale+dy)*width+(x+4)*scale+dx)*4;pixels[p]=pixels[p+1]=pixels[p+2]=0;}
 const decoded=jsQR(pixels,width,width,{inversionAttempts:'dontInvert'});
 assert.equal(decoded?.data,value,'independent QR scanner must recover the exact URL');
}
assert.throws(()=>roomQrMatrix('x'.repeat(193)),/terlalu panjang/);
console.log('PASS: independent QR decoding and max capacity');

const admin=readFileSync(new URL('../src/components/fnb-guest-admin.tsx',import.meta.url),'utf8');
assert.match(admin,/disabled=\{busy\|\|\(!selected&&!isGeneral\)\} onClick=\{\(\)=>setQrRoom\(room\)\}/);
assert.match(admin,/setRoom\(e\.target\.value\);setQrRoom\(''\)/);
assert.match(admin,/selected&&qrRoom===selected\.id\?permanentRoomQrLink\(selected\.id\)/);
assert.match(admin,/\{qr&&<a[^>]+href=\{qr\}[^>]+download=\{[^}]+\}>Unduh QR<\/a>/);
assert.match(admin,/ctx\.general_qr_enabled&&<option value="general">Umum<\/option>/);
assert.match(admin,/QR-Dapur-Umum\.svg/);
assert.doesNotMatch(admin,/window\.location|QR preview hanya untuk tes|!preview/);
console.log('PASS: canonical LIVE QR, generate button, stale QR reset and download contract');

 // Run the actual TanStack search parser and serializer, then validate again.
 // Repeated canonicalization must retain the printed QR and the room QR.
 for (const [url,expected] of [
  [permanentGeneralQrLink(),{room:undefined,general:1}],
  [canonical,{room:uuid,general:undefined}],
  ['https://app.baturaden25.com/pesan-dapur?general=true',{room:undefined,general:1}],
  ['https://app.baturaden25.com/pesan-dapur?general=0',{room:undefined,general:undefined}],
  ['https://app.baturaden25.com/pesan-dapur?general=false',{room:undefined,general:undefined}],
  ['https://app.baturaden25.com/pesan-dapur',{room:undefined,general:undefined}],
  ['https://app.baturaden25.com/pesan-dapur?room=invalid',{room:undefined,general:undefined}],
  [canonical+'&general=1',{room:uuid,general:1}],
 ]){
  const initial=normalizeGuestQrSearch(defaultParseSearch(new URL(url).search));
  assert.deepEqual(initial,expected);
  const serialized=defaultStringifySearch(initial);
  assert.deepEqual(normalizeGuestQrSearch(defaultParseSearch(serialized)),expected);
  assert.deepEqual(normalizeGuestQrSearch(initial),expected);
  if (url===permanentGeneralQrLink()) assert.equal(serialized,'?general=1');
  if (url===canonical) assert.equal(serialized,'?room='+uuid);
 }
 assert.deepEqual(normalizeGuestQrSearch({general:'1'}),{room:undefined,general:1});
 assert.deepEqual(normalizeGuestQrSearch({general:'yes'}),{room:undefined,general:undefined});
 const route=readFileSync(new URL('../src/routes/pesan-dapur.tsx',import.meta.url),'utf8');
 assert.match(route,/validateSearch:normalizeGuestQrSearch/);
 assert.ok(route.includes('const scope=general?(room?undefined:"general"):room;'),'Both valid scopes must be rejected; never reinterpret a room QR as general');
 console.log('PASS: real TanStack parse/serialize round trip, canonical QR, hydration and ambiguous scope rejection');
