import { expect, test } from 'bun:test';
import { ROOM_AVS_GRACE_MS, roomAvsPresentation } from '../src/lib/room-avs-presentation';

const checkout = '2026-12-03T00:00:00+07:00';
const endMs = Date.parse(checkout);

test('Before CO the AVS stays green, including the previous fifteen minutes', () => {
  expect(roomAvsPresentation(true, checkout, endMs-15*60_000)).toBe('occupied');
  expect(roomAvsPresentation(true, checkout, endMs-1)).toBe('occupied');
});
test('The first fifteen minutes AFTER CO are yellow visual grace, not a new charge', () => {
  expect(ROOM_AVS_GRACE_MS).toBe(900_000);
  expect(roomAvsPresentation(true, checkout, endMs)).toBe('grace');
  expect(roomAvsPresentation(true, checkout, endMs+60_000)).toBe('grace');
  expect(roomAvsPresentation(true, checkout, endMs+14*60_000+59_999)).toBe('grace');
});
test('Red starts at exactly +15m and continues until Checkout is completed', () => {
  expect(roomAvsPresentation(true, checkout, endMs+ROOM_AVS_GRACE_MS)).toBe('overtime');
  expect(roomAvsPresentation(true, checkout, endMs+3*60*60_000)).toBe('overtime');
});
test('Booking indicator colors remain separate from yellow grace', () => {
  expect(roomAvsPresentation(false, null, endMs, 'booking')).toBe('booking');
  expect(roomAvsPresentation(false, null, endMs, 'late')).toBe('late');
  expect(roomAvsPresentation(false, null, endMs, 'expired')).toBe('expired');
  expect(roomAvsPresentation(false, null, endMs, 'unknown')).toBe('unknown');
});
test('Missing invalid timestamps never claim a live room is on time', () => {
  expect(roomAvsPresentation(true, null, endMs)).toBe('unknown');
  expect(roomAvsPresentation(true, 'not-a-time', endMs)).toBe('unknown');
  expect(roomAvsPresentation(true, checkout, NaN)).toBe('unknown');
});
