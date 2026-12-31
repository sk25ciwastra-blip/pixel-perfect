import { test, expect } from 'bun:test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { reservationCardFields, reservationCardFilename, RESERVATION_CARD_CAPTION } from '../src/lib/reservation-card';
import { whatsAppReservationChatUrl, whatsAppReservationRecipient, whatsAppReservationWebUrl, whatsAppContactUrl, contextualTransactionDraft, isWindowsWhatsApp, whatsAppTargetLinks, renderWhatsAppTarget, requestWhatsAppPwa, WHATSAPP_PWA_EXTENSION_ID } from '../src/lib/whatsapp';
import type { OfferDetail } from '../src/lib/reservation-offers';
import { renderPendingReservationMessage, pendingReservationMessageFingerprint } from '../src/lib/reservation-whatsapp-message';
import { OWNER_APPROVED_QUOTE_TEMPLATE } from '../src/lib/whatsapp-template-approved';

const pending = {
  id: 'bcc96661-b33a-45ab-8d99-35368e6e8c0e',
  guest_name: 'Saipul', address: 'Jl. Ciwastra, Bandung', phone: '081234567890',
  phone_last4: '7890', room_id: 'room-uuid', package_id: 'package-uuid',
  room_number: '05', room_type: 'Deluxe', package_name: 'Paket 2 Jam',
  scheduled_check_in: '2026-11-27T10:10:00+07:00',
  scheduled_check_out: '2026-11-27T12:10:00+07:00',
  day_mode: 'weekend', guest_count: 2, total: 90_000, minimum_dp: 45_000,
  minimum_dp_mode: 'PERCENTAGE', minimum_dp_value: 50,
  status: 'DRAFT', created_at: '2026-11-26T00:00:00+07:00',
  sent_marked_at: null, transaction_number: null, reason: null,
} satisfies OfferDetail;

test('Card uses stored reservation snapshot, 50 percent DP and WIB times', () => {
  const card = reservationCardFields(pending);
  expect(card.name).toBe('Saipul');
  expect(card.address).toBe('Jl. Ciwastra, Bandung');
  expect(card.phone).toBe('081234567890');
  expect(card.roomNumber).toBe('05');
  expect(card.roomPrice).toBe(90_000);
  expect(card.extraCharge).toBe(0);
  expect(card.total).toBe(90_000);
  expect(card.minimumDp).toBe(45_000);
  expect(card.dpLabel).toContain('50%');
  expect(card.checkIn).toContain('10.10');
  expect(card.checkOut).toContain('12.10');
  expect(card.checkIn).toContain('WIB');
  expect(card.checkInDate).toContain('27 Nov 2026');
  expect(card.checkInTime).toBe('10.10 WIB');
  expect(card.checkOutDate).toContain('27 Nov 2026');
  expect(card.checkOutTime).toBe('12.10 WIB');
  expect(reservationCardFilename(pending)).toBe('RESERVASI-Saipul-bcc96661.jpg');
  expect(RESERVATION_CARD_CAPTION).toContain('Halo Kak');
});

test('Card separately shows room rate and extra-guest fee; does not invent payment', () => {
  const card = reservationCardFields({ ...pending, guest_count: 3, total: 140_000, minimum_dp: 70_000 });
  expect(card.roomPrice).toBe(90_000);
  expect(card.extraCharge).toBe(50_000);
  expect(card.total).toBe(140_000);
  expect(card.minimumDp).toBe(70_000);
});

test('Card rejects contradictory snapshots and schedules', () => {
  expect(() => reservationCardFields({ ...pending, minimum_dp: 95_000 })).toThrow();
  expect(() => reservationCardFields({ ...pending, scheduled_check_out: pending.scheduled_check_in })).toThrow();
  expect(() => reservationCardFields({ ...pending, address: '' })).toThrow();
});

test('Embedded QRIS asset matches the Owner-supplied independently decoded source', () => {
  const qr = readFileSync('public/assets/qris-resmi-baturaden25.png');
  expect(qr.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(qr.length).toBe(1590);
  expect(createHash('sha256').update(qr).digest('hex'))
    .toBe('be77190994647e9408859ecf62a9a0f5a6e5f1ac39be0c28e1ddf9e903b8f42a');
});

test('Approved staff illustrations load from the official QRIS artwork', () => {
  for (const name of ['staff-reservasi-pria.webp', 'staff-reservasi-wanita.webp']) {
    const photo = readFileSync('public/assets/' + name);
    expect(photo.subarray(0, 4).toString()).toBe('RIFF');
    expect(photo.subarray(8, 12).toString()).toBe('WEBP');
  }
});


test('approved navy/gold visual anatomy keeps an unpaid warning, never a paid checkmark', () => {
  const source = readFileSync('src/lib/reservation-card.ts', 'utf8');
  expect(source).toContain("text(ctx, 'QRIS'");
  expect(source).toContain("text(ctx, 'Pembayaran Reservasi'");
  expect(source).toContain("panelTitle(ctx, 'PILIHAN PEMBAYARAN'");
  expect(source).toContain("text(ctx, 'atau'");
  expect(source).toContain('Shield is decorative; never render a paid/confirmed tick');
  expect(source).toContain('Ini bukan bukti bahwa booking telah dilakukan.');
  expect(source).toContain('Reservasi baru tercatat setelah pembayaran kami terima.');
  expect(source).toContain("ctx.imageSmoothingEnabled = false");
  expect(source).not.toContain("text(ctx, '✓'");
});

test('Reservation WhatsApp opens the intended Indonesian recipient with a short unsent caption', () => {
  for (const phone of ['081234567890', '+6281234567890', '6281234567890', '81234567890', '08 1234-567890']) {
    const href = whatsAppReservationChatUrl(phone, RESERVATION_CARD_CAPTION);
    expect(href).toBeDefined();
    const link = new URL(href!);
    expect(link.origin).toBe('https://wa.me');
    expect(link.pathname).toBe('/6281234567890');
    expect(link.searchParams.get('text')).toBe(RESERVATION_CARD_CAPTION);
  }
  expect(whatsAppReservationChatUrl('081234567890')).toBe('https://wa.me/6281234567890');
  for (const phone of ['0812', '', '0000000000', '62081234567890', '++6281234567890', '081234abc567']) {
    expect(whatsAppReservationChatUrl(phone, 'halo')).toBeUndefined();
  }
});

test('Desktop WhatsApp Web recipient-only link matches Owner-proven URL without extra parameters', () => {
  for (const phone of ['081234567890', '+6281234567890', '6281234567890', '81234567890', '08 1234-567890']) {
    const href = whatsAppReservationWebUrl(phone);
    expect(href).toBeDefined();
    const link = new URL(href!);
    expect(link.origin).toBe('https://web.whatsapp.com');
    expect(link.pathname).toBe('/send');
    expect(link.searchParams.get('phone')).toBe('6281234567890');
    expect(link.search).toBe('?phone=6281234567890');
    expect(link.searchParams.get('text')).toBeNull();
    expect(whatsAppReservationRecipient(phone)).toBe('6281234567890');
  }
  for (const phone of ['', '0812', '62081234567890', '++6281234567890', '081234abc567']) {
    expect(whatsAppReservationWebUrl(phone, 'halo')).toBeUndefined();
    expect(whatsAppReservationRecipient(phone)).toBeUndefined();
  }
  expect(whatsAppReservationWebUrl('081234567890')).toBe('https://web.whatsapp.com/send?phone=6281234567890');
});

test('official reservation template uses saved price, guest count and 50 percent DP without creating TRX', () => {
  const message = renderPendingReservationMessage(pending, OWNER_APPROVED_QUOTE_TEMPLATE);
  expect(message).toContain('Halo Kak Saipul');
  expect(message).toContain('Rp 90.000');
  expect(message).toContain('Rp 45.000');
  expect(message).toContain('05');
  expect(message).toContain('WIB');
  expect(message).not.toContain('TRX');
  const extra = renderPendingReservationMessage(
    { ...pending, guest_count: 3, total: 140000, minimum_dp: 70000 },
    OWNER_APPROVED_QUOTE_TEMPLATE,
  );
  expect(extra).toContain('Rp 50.000');
  expect(extra).toContain('Rp 140.000');
  expect(extra).toContain('3 Orang');
  expect(() => renderPendingReservationMessage(
    { ...pending, status: 'CONVERTED' }, OWNER_APPROVED_QUOTE_TEMPLATE,
  )).toThrow('tidak lagi menunggu pembayaran');
  expect(() => renderPendingReservationMessage(pending, 'Halo [NOMOR_TRANSAKSI]')).toThrow();
  expect(pendingReservationMessageFingerprint(pending)).not.toBe(
    pendingReservationMessageFingerprint({ ...pending, total: 140000 }),
  );
});

test('shared contact route rejects malformed numbers and adapts desktop/mobile with the same draft', () => {
  for(const phone of ['081234567890','+6281234567890','6281234567890','81234567890']){
    const desktop = new URL(whatsAppContactUrl(phone, 'Halo & terima kasih', 'Windows NT')!);
    const mobile = new URL(whatsAppContactUrl(phone, 'Halo & terima kasih', 'Android Mobile')!);
    expect(desktop.origin).toBe('https://web.whatsapp.com');
    expect(desktop.searchParams.get('phone')).toBe('6281234567890');
    expect(mobile.origin).toBe('https://wa.me');
    expect(mobile.pathname).toBe('/6281234567890');
    expect(desktop.searchParams.get('text')).toBe(mobile.searchParams.get('text'));
  }
  for(const invalid of ['0812','62081234567890','081234abc567','++6281234567890','']){
    expect(whatsAppContactUrl(invalid, 'Halo', 'Windows NT')).toBeUndefined();
    expect(whatsAppContactUrl(invalid, 'Halo', 'Android')).toBeUndefined();
  }
});
test('transaction contact follows the clicked transaction, status and WIB timestamps, not financial claims', () => {
  const trx={transaction_number:'BTRDTRX-000001',status:'booking',scheduled_check_in:'2026-12-11T06:00:00Z',scheduled_check_out:'2026-12-11T08:00:00Z',started_at:'2026-12-11T06:30:00Z',ends_at:'2026-12-11T08:30:00Z',checked_out_at:'2026-12-11T08:20:00Z'};
  const booking=contextualTransactionDraft(trx,'Tamu Uji','02','Standard','Paket 2 Jam');
  expect(booking).toContain('jadwal Booking');
  expect(booking).toContain('13.00');
  expect(booking).toContain('15.00');
  expect(booking).not.toContain('13.30');
  const stay=contextualTransactionDraft({...trx,status:'check_in'},'Tamu Uji','02');
  expect(stay).toContain('Batas Check-out');
  expect(stay).toContain('15.30');
  expect(stay).not.toContain('Jadwal Check-in');
  expect(contextualTransactionDraft({...trx,status:'check_out'})).toContain('15.20');
  expect(contextualTransactionDraft({...trx,status:'cancelled'})).not.toContain('Jadwal Check-in');
  for(const s of [booking,stay]) {
    expect(s).toContain('BTRDTRX-000001');
    expect(s).not.toContain('Rp');
    expect(s).not.toContain('overtime');
  }
});

test('Windows official desktop and web links retain the normalized guest number without a long message',()=>{
  for(const phone of ['081234567890','+6281234567890','6281234567890','81234567890']) {
    const target=whatsAppTargetLinks(phone)!;
    expect(target.number).toBe('6281234567890');
    expect(Object.keys(target).sort()).toEqual(['number','official','web']);
    expect(target.web).toBe('https://web.whatsapp.com/send?phone=6281234567890');
    expect(target.official).toBe('https://wa.me/6281234567890');
  }
  expect(whatsAppTargetLinks('081234abc567')).toBeUndefined();
  expect(isWindowsWhatsApp('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/158.0')).toBe(true);
  expect(isWindowsWhatsApp('Android Mobile')).toBe(false);
  expect(isWindowsWhatsApp('Macintosh')).toBe(false);
});

test('Windows contact modal uses the owner-confirmed HTTPS link first; never auto-launches a native protocol',()=>{
  const source=readFileSync('src/lib/whatsapp.ts','utf8');
  expect(source).not.toContain('window.location.assign(target.native)');
  expect(source).not.toContain('whatsapp://send?phone=');
  expect(source).toContain("makeLink('Buka WhatsApp Desktop (wa.me)',links.official,true)");
  expect(source).toContain("makeLink('Buka chat di WhatsApp Web',links.web)");
  expect(source).toContain("link.target = '_blank'; link.rel = 'noopener noreferrer'");
  expect(source).toContain("copyButton('Salin nomor tujuan',number)");
  expect(source).toContain("copyButton('Salin pesan sesuai transaksi',draft)");
  expect(source).toContain('dialog.showModal()');
});

test('Windows recovery renders only exact HTTPS destinations, retains draft and closes without sending', async()=>{
  let copied='', closed=false;
  class FixtureNode {
    children: FixtureNode[]=[];
    style={cssText:''};
    textContent='';
    value='';
    href='';
    target='';
    rel='';
    listeners: Record<string,()=>unknown>={};
    attrs: Record<string,string>={};
    constructor(public tag: string){}
    get ownerDocument(){return fixtureDoc;}
    append(...nodes: FixtureNode[]){this.children.push(...nodes);}
    appendChild(node: FixtureNode){this.children.push(node);return node;}
    replaceChildren(...nodes: FixtureNode[]){this.children=nodes;}
    setAttribute(key: string,value: string){this.attrs[key]=value;}
    addEventListener(name: string,listener: ()=>unknown){this.listeners[name]=listener;}
    select(){}
  }
  const fixtureDoc={
    createElement:(tag: string)=>new FixtureNode(tag),
    defaultView:{navigator:{clipboard:{writeText:async(value:string)=>{copied=value;}}}},
  };
  const root=new FixtureNode('root');
  const target=whatsAppTargetLinks('081234567890')!;
  renderWhatsAppTarget(root as unknown as HTMLElement,target,'Halo & uji transaksi',()=>{closed=true;});
  const nodes=root.children[0]!.children;
  const links=nodes.filter(node=>node.tag==='a');
  expect(links.map(link=>[link.href,link.target,link.rel])).toEqual([
    ['https://wa.me/6281234567890?text=Halo%20%26%20uji%20transaksi','_blank','noopener noreferrer'],
    ['https://web.whatsapp.com/send?phone=6281234567890&text=Halo%20%26%20uji%20transaksi','_blank','noopener noreferrer'],
  ]);
  expect(nodes.find(node=>node.tag==='input')?.value).toBe('+6281234567890');
  expect(nodes.find(node=>node.tag==='textarea')?.value).toBe('Halo & uji transaksi');
  await nodes.find(node=>node.textContent==='Salin nomor tujuan')!.listeners.click!();
  expect(copied).toBe('+6281234567890');
  await nodes.find(node=>node.textContent==='Salin pesan sesuai transaksi')!.listeners.click!();
  expect(copied).toBe('Halo & uji transaksi');
  await nodes.find(node=>node.textContent==='Tutup')!.listeners.click!();
  expect(closed).toBe(true);
  renderWhatsAppTarget(root as unknown as HTMLElement,whatsAppTargetLinks('+6289876543210')!,undefined);
  const next=root.children[0]!.children;
  expect(next.find(node=>node.tag==='input')?.value).toBe('+6289876543210');
  expect(next.find(node=>node.tag==='textarea')).toBeUndefined();
  expect(next.filter(node=>node.tag==='a').map(node=>node.href)).toEqual([
    'https://wa.me/6289876543210','https://web.whatsapp.com/send?phone=6289876543210',
  ]);
});

test('Windows PWA bridge sends only exact normalized recipient, bounded draft and fixed extension ID',async()=>{
  const calls: unknown[][]=[];
  const runtime={sendMessage:(...args: Parameters<NonNullable<Parameters<typeof requestWhatsAppPwa>[2]>['sendMessage']>) => {
    calls.push(args.slice(0,2)); args[2]({ok:true,focused:true,draftIncluded:true});
  }};
  expect(await requestWhatsAppPwa('081234567890','Halo & uji',runtime)).toBe('focused');
  expect(calls).toEqual([[WHATSAPP_PWA_EXTENSION_ID,{type:'B25_OPEN_WHATSAPP_CHAT_V1',phone:'6281234567890',draft:'Halo & uji'}]]);
  expect(await requestWhatsAppPwa('0812',undefined,runtime)).toBe('unavailable');
  expect(await requestWhatsAppPwa('081234567890','a'.repeat(1501),runtime)).toBe('unavailable');
  expect(calls.length).toBe(1);
  expect(await requestWhatsAppPwa('081234567890','Draf',{sendMessage:(_id,_req,cb)=>cb({ok:true,focused:true})})).toBe('draft-unconfirmed');
  expect(await requestWhatsAppPwa('081234567890',undefined,{sendMessage:(_id,_req,cb)=>cb({ok:true,focused:false})})).toBe('navigated');
  expect(await requestWhatsAppPwa('081234567890',undefined,{sendMessage:(_id,_req,cb)=>cb({ok:false})})).toBe('unavailable');
  expect(await requestWhatsAppPwa('081234567890',undefined,{sendMessage:()=>{}},5)).toBe('unconfirmed');
  expect(await requestWhatsAppPwa('081234567890',undefined,{lastError:{message:'missing'},sendMessage:(_id,_req,cb)=>cb(null)})).toBe('unavailable');
});

test('production extension key matches bridge ID and host permissions stay narrow',()=>{
  const manifest=JSON.parse(readFileSync('scripts/whatsapp-pwa-extension/manifest.json','utf8'));
  const hash=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32);
  const id=[...hash].map(c=>String.fromCharCode(97+parseInt(c,16))).join('');
  expect(id).toBe(WHATSAPP_PWA_EXTENSION_ID);
  expect(manifest.host_permissions).toEqual(['https://web.whatsapp.com/*']);
  expect(manifest.externally_connectable).toEqual({matches:['https://app.baturaden25.com/*']});
  expect(manifest.permissions).toBeUndefined();
  expect(manifest.content_scripts).toBeUndefined();
  expect(execFileSync(process.execPath,['scripts/whatsapp-pwa-extension/test.mjs'],{encoding:'utf8'})).toContain('PASS: two contacts same existing tab');
});
