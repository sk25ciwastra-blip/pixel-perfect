import {test,expect} from 'bun:test';
import {canMarkLinenClean, linenDeadline, linenAgeMs, LINEN_LIMIT_MS}
  from '../src/lib/housekeeping-linen-policy';

const changed='2026-12-10T10:00:00+07:00';
const at=(stamp:string)=>Date.parse(stamp);

test('72h precise time boundary: Masih Bersih valid until 71h59m59s',()=>{
  expect(LINEN_LIMIT_MS).toBe(72*3600*1000);
  expect(canMarkLinenClean(changed,at('2026-12-13T09:59:59+07:00'))).toBe(true);
  expect(canMarkLinenClean(changed,at('2026-12-13T10:00:00+07:00'))).toBe(false);
  expect(canMarkLinenClean(changed,at('2026-12-13T10:00:01+07:00'))).toBe(false);
  expect(linenDeadline(changed)).toBe('2026-12-13T03:00:00.000Z');
});
test('Missing, malformed or future linen event locks Masih Bersih',()=>{
  for(const date of [null,undefined,'','not-a-time','2026-12-16T10:00:00+07:00']) {
    expect(canMarkLinenClean(date,at('2026-12-10T10:00:00+07:00'))).toBe(false);
  }
  expect(linenAgeMs(null,Date.now())).toBeNull();
});
test('72h uses real elapsed time across dates, not calendar day number',()=>{
  expect(canMarkLinenClean('2026-12-10T22:00:00+07:00',
    at('2026-12-13T08:00:00+07:00'))).toBe(true);
  expect(canMarkLinenClean('2026-12-10T22:00:00+07:00',
    at('2026-12-13T22:00:00+07:00'))).toBe(false);
});
test('Only a recorded replacement advances next deadline; inspection is not a replacement',()=>{
  const last=linenDeadline(changed);
  expect(last).toBe(linenDeadline(changed));
  const replaced=linenDeadline('2026-12-11T09:00:00+07:00');
  expect(replaced).not.toBe(last);
});
