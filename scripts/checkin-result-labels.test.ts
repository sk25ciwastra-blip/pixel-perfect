import {test,expect} from 'bun:test';
import {readFileSync} from 'node:fs';
import {checkInResultLabels} from '../src/lib/checkin-result-labels';
test('persisted transaction supplies room and package regardless of availability',()=>{
  expect(checkInResultLabels({rooms:{room_number:'04',room_types:{name:'Superior B'}},packages:{name:'Paket 4 Jam'}},false)).toEqual({room:'04 / Superior B',packageName:'Paket 4 Jam',incomplete:false});
  expect(checkInResultLabels({rooms:{room_number:'10',room_types:{name:'Deluxe'}},packages:{name:'Paket Harian'}},false)).toEqual({room:'10 / Deluxe',packageName:'Paket Harian',incomplete:false});
});
test('loading and missing relation are explicit, no invented room',()=>{
  expect(checkInResultLabels(undefined,true)).toEqual({room:'Memuat…',packageName:'Memuat…',incomplete:false});
  expect(checkInResultLabels(undefined,false)).toEqual({room:'Belum tersedia',packageName:'Belum tersedia',incomplete:true});
  expect(checkInResultLabels({rooms:{room_number:'04',room_types:null},packages:{name:'Paket 4 Jam'}},false)).toEqual({room:'04 / Tipe belum tersedia',packageName:'Paket 4 Jam',incomplete:true});
});
test('success reads saved TRX instead of form selections and guards realtime reset',()=>{
  const popup=readFileSync('src/components/check-in-berhasil.tsx','utf8');
  const form=readFileSync('src/components/formulir-pemesanan.tsx','utf8');
  expect(popup).toContain('rooms(room_number,room_types(name)),packages(name)');
  expect(popup).toContain(".eq('transaction_number', transactionNumber).single()");
  expect(popup).toContain('checkInResultLabels(t, result.isPending)');
  expect(popup).toContain('result.isError || labels.incomplete');
  expect(popup).toContain('void result.refetch()');
  expect(form).toContain('if(saving||savedNumber||limitedQuote||pending.current||offer||!dayModeReady||slotStartMs===null)return;');
  const line=form.split('\n').find(line=>line.includes('if (savedNumber) return <CheckInBerhasil'));
  expect(line).toContain('transactionNumber={savedNumber} onClose={onClose}');
  expect(line).not.toContain('selectedRoom');
  expect(line).not.toContain('selectedPackage');
});

test('saved room/package and the actual adjusted checkout remain in the same success query',()=>{
 const popup=readFileSync('src/components/check-in-berhasil.tsx','utf8');
 expect(popup).toContain('started_at,ends_at,scheduled_check_in,scheduled_check_out');
 expect(popup).toContain('booking ? t?.scheduled_check_out : t?.ends_at');
});
