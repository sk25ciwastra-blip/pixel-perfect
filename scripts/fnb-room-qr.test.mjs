import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {roomQrMatrix} from '../src/lib/fnb-room-qr.ts';
const require=createRequire(import.meta.url);
const jsQR=require(require.resolve('jsqr',{paths:[resolve('node_modules/.fnb-test-tools')]}));
for(const value of ['https://baturaden.example/pesan-dapur?room=12345678-1234-4321-9876-123456789abc','https://example.org/pesan-dapur?room=ffffffff-ffff-ffff-ffff-ffffffffffff','x'.repeat(192)]){
 const matrix=roomQrMatrix(value);assert.equal(matrix.length,49);
 const scale=6, width=(49+8)*scale, pixels=new Uint8ClampedArray(width*width*4).fill(255);
 for(let y=0;y<49;y++)for(let x=0;x<49;x++)if(matrix[y][x])for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){const p=(((y+4)*scale+dy)*width+(x+4)*scale+dx)*4;pixels[p]=pixels[p+1]=pixels[p+2]=0;}
 const decoded=jsQR(pixels,width,width,{inversionAttempts:'dontInvert'});
 assert.equal(decoded?.data,value,'independent QR scanner must recover the exact URL');
}
assert.throws(()=>roomQrMatrix('x'.repeat(193)),/terlalu panjang/);
console.log('PASS: independent QR decoding and max capacity');
