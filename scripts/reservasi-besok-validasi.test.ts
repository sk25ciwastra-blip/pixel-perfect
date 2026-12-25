import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { canonicalIndonesianWhatsApp } from '../src/lib/guest-search';
import { quoteCheckInWib } from '../src/lib/booking-quote';

const code = readFileSync('src/components/formulir-pemesanan.tsx','utf8');
const offer = code.slice(code.indexOf('  async function saveOffer()'),code.indexOf('  async function save(event:'));
test('3 December 2026, 07.00 WIB is a valid future reservation timestamp from 2 December', () => {
  const start = quoteCheckInWib('2026-12-03','07:00');
  expect(start).toBe('2026-12-03T07:00:00+07:00');
  expect(Date.parse(start!)).toBeGreaterThan(Date.parse('2026-12-02T21:25:00+07:00'));
  expect(new Date(Date.parse(start!)+1440*60_000).toISOString()).toBe('2026-12-04T00:00:00.000Z');
});
test('guest WhatsApp from screenshot is supported in national and canonical format',()=>{
 expect(canonicalIndonesianWhatsApp('083182154976')).toBe('6283182154976');
 expect(canonicalIndonesianWhatsApp('+6283182154976')).toBe('6283182154976');
});
test('valid reservation cannot be blocked by optional guest suggestions',()=>{
 expect(code).toContain('const quoteData = [rooms, roomTypes, packages, packagePrices];');
 expect(code).not.toContain('const quoteData = [rooms, roomTypes, packages, packagePrices, guests];');
 expect(offer).not.toContain('Lengkapi data tamu, WhatsApp Indonesia, jadwal, dan tunggu harga serta DP resmi.');
 expect(offer).toContain('if (!quoteDayReady)');
 expect(offer).toContain('if (quoteMinimumDp === null)');
 expect(offer).toContain('if (!quoteDraft.checkIn)');
 expect(offer).toContain('if (!selectedRoom?.active || !selectedRoomType || !selectedPackage?.active || selectedPrice <= 0)');
 expect(offer).toContain("if (!canonicalPhone)");
 expect(offer).toContain("supabase.rpc('create_reservation_offer_with_request'");
});
test('changing date, time, or typed guest fields clears old error',()=>{
 expect(code).toContain("setDayModeDate('');setScheduledDate(event.target.value)");
 expect(code).toContain("setScheduledTime(event.target.value);setError('')");
 expect(code).toContain("formatGuestWhatsAppInput(event.target.value)");
 expect(code).toContain("setPhone(nextPhone); setError('')");
 expect(code).toContain("setName(event.target.value); setError('')");
});
test('no mutation of existing financial, booking, or reservation rows',()=>{
 expect(offer).not.toContain("from('transactions').update");
 expect(offer).not.toContain("from('reservation_offers').update");
 expect(offer).not.toContain("from('reservation_offers').delete");
 expect(offer).toContain('offerRequest.current?.key !== key');
 expect(offer).toContain('crypto.randomUUID()');
});
