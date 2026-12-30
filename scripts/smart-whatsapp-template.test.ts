import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { SMART_BOOKING, SMART_GRACE, SMART_OVERTIME, SMART_THANK_YOU, roomContactKind, renderRoomContact } from '../src/lib/whatsapp-smart-templates';
import { validateWhatsAppTemplate, renderWhatsAppTemplate } from '../src/lib/whatsapp-template-core';
const stay={id:'test',transaction_number:'BTRDTRX-000001',status:'check_in',scheduled_check_in:null,ends_at:'2026-12-29T12:00:00+07:00',checked_out_at:null};
const end=Date.parse(stay.ends_at);
test('Smart templates validate and have automatic-message footer',()=>{
  for(const [kind,body] of [['KONFIRMASI_BOOKING',SMART_BOOKING],['PENGINGAT_WAKTU_HABIS',SMART_GRACE],['PEMBERITAHUAN_OVERTIME',SMART_OVERTIME],['UCAPAN_TERIMA_KASIH',SMART_THANK_YOU]] as const){
    expect(validateWhatsAppTemplate(kind,body)).toEqual([]);
    expect(body).toContain('_Pesan ini dibuat secara otomatis');
  }
  expect(renderWhatsAppTemplate('UCAPAN_TERIMA_KASIH',SMART_THANK_YOU,{NAMA_TAMU:'Tamu Uji'})).toContain('hello@baturaden25.com');
});
test('Room click state follows official checkout time; no charge at exactly 15 minutes',()=>{
  expect(roomContactKind(stay,end-1)).toBeNull();
  expect(roomContactKind(stay,end)).toBe('PENGINGAT_WAKTU_HABIS');
  expect(roomContactKind(stay,end+900000)).toBe('PENGINGAT_WAKTU_HABIS');
  expect(roomContactKind(stay,end+900001)).toBe('PEMBERITAHUAN_OVERTIME');
  expect(roomContactKind({...stay,status:'booking'},end+900001)).toBeNull();
  expect(roomContactKind({...stay,checked_out_at:stay.ends_at},end+900001)).toBeNull();
  expect(roomContactKind({...stay,ends_at:null},end+900001)).toBeNull();
  const grace=renderRoomContact(stay,'Tamu Uji','09',SMART_GRACE,end+60000);
  expect(grace).toContain('12.15');
  const overtime=renderRoomContact(stay,'Tamu Uji','09',SMART_OVERTIME,end+960000);
  expect(overtime).toContain('50.000');
  expect(overtime).toContain('Estimasi');
  expect(overtime).toContain('16 menit');
  expect(overtime).not.toContain('[BIAYA_OVERTIME]');
});
test('Contact wiring follows actual success, no send or billing side effects',()=>{
  const dash=readFileSync('src/routes/index.tsx','utf8');
  expect(dash).toContain('void contactRoom(item, "checkout")');
  expect(dash.indexOf('void contactRoom(item, "checkout")')).toBeGreaterThan(dash.indexOf('setCheckoutSuccess({ checkout'));
  expect(dash).toContain('void contactRoom(item, "room")');
  const detail=readFileSync('src/components/detail-transaksi.tsx','utf8');
  expect(detail).toContain('openWhatsApp(guest.phone)');
  expect(detail).not.toContain('contextualTransactionDraft');
  const popup=readFileSync('src/components/check-in-berhasil.tsx','utf8');
  expect(popup).toContain('if (!downloaded || !printPrepared)');
  expect(popup).toContain('if (await openDigitalChat()) onClose()');
  const contact=readFileSync('src/lib/smart-whatsapp-contact.ts','utf8');
  expect(contact).toContain('read_active_whatsapp_reminder_template');
  expect(contact).not.toMatch(/\.insert\(|\.update\(|\.delete\(/);
});

test('special-period room drafts show Rp70k and preserve a regular saved template',()=>{
  const special={...stay,ends_at:'2027-01-01T23:30:00+07:00'};
  const start=Date.parse(special.ends_at);
  expect(renderRoomContact(special,'Tamu Uji','09',SMART_GRACE,start+60000)).toContain('Rp70.000/jam');
  const late=renderRoomContact(special,'Tamu Uji','09',SMART_OVERTIME,start+900001+3600000);
  expect(late).toContain('Rp70.000/jam');
  expect(late).toContain('140.000');
  expect(late).not.toContain('50.000');
  expect(renderRoomContact(stay,'Tamu Uji','09',SMART_GRACE,end+60000)).toContain('Rp50.000/jam');
});
