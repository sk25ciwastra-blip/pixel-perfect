import { expect, test } from 'bun:test';
import { hitungPenambahanTamu } from '../src/lib/penambahan-tamu';

test('second guest remains included, zero charge', () => {
  expect(hitungPenambahanTamu(1, 1)).toMatchObject({sesudah:2,tambahanBerbayar:0,biaya:0});
});
test('add one after two guests = Rp50.000', () => {
  expect(hitungPenambahanTamu(2, 1)).toMatchObject({sesudah:3,tambahanBerbayar:1,biaya:50000});
});
test('fourth guest adds only Rp50.000, not double-charged total Rp100.000', () => {
  expect(hitungPenambahanTamu(3, 1)).toMatchObject({sesudah:4,jumlahBerbayarSesudah:2,tambahanBerbayar:1,biaya:50000});
});
test('add two when already three guests = Rp100.000', () => {
  expect(hitungPenambahanTamu(3, 2)).toMatchObject({sesudah:5,tambahanBerbayar:2,biaya:100000});
});
test('add two starting from one = only third guest charged', () => {
  expect(hitungPenambahanTamu(1, 2)).toMatchObject({sesudah:3,tambahanBerbayar:1,biaya:50000});
});
test('reject negatives, fractions, zero, invalid/unknown occupancy, or >20 people',()=>{
  for(const [now,add] of [[0,1],[2,0],[2,-1],[2,1.5],[2,19],[20,1],[NaN,1],[2,Infinity]]) {
    expect(()=>hitungPenambahanTamu(now,add)).toThrow();
  }
});
