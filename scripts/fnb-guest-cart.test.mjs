import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adjustGuestQuantity,MAX_GUEST_QUANTITY} from '../src/lib/fnb-guest-cart.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('quantity arrows are immutable, preserve other items and clamp to 0–99',()=>{
 const original={a:1,b:3};
 assert.deepEqual(adjustGuestQuantity(original,'a',1),{a:2,b:3});
 assert.deepEqual(adjustGuestQuantity(original,'a',-1),{b:3});
 assert.deepEqual(original,{a:1,b:3});
 assert.deepEqual(adjustGuestQuantity({},'a',-1),{});
 assert.deepEqual(adjustGuestQuantity({},'a',1),{a:1});
 assert.deepEqual(adjustGuestQuantity({a:MAX_GUEST_QUANTITY},'a',1),{a:99});
});
test('QR route mounts Outlet instead of operational providers',()=>{
 const root=read('src/routes/__root.tsx');
 const guest=root.slice(root.indexOf('function RootComponent()'),root.indexOf('function OperationalRoot()'));
 assert.match(guest,/pathname === '\/pesan-dapur' \|\| pathname === '\/pesan-dapur\/'/);
 assert.match(guest,/guestRoute \? <Outlet \/> : <OperationalRoot \/>/);
 assert.doesNotMatch(guest,/<(?:PeranProvider|OperationalNotificationProvider|Opening|PremiumConfirmationProvider)/);
 const staff=root.slice(root.indexOf('function OperationalRoot()'),root.indexOf('function AccessGate('));
 assert.match(staff,/<OperationalNotificationProvider>/);
 assert.match(staff,/<AccessGate><Outlet \/><\/AccessGate>/);
});
test('selection can occur before access; submitting remains access-gated',()=>{
 const page=read('src/routes/pesan-dapur.tsx');
 assert.match(page,/quantityLocked=!catalog\?\.accepting_orders\|\|busy\|\|!!pending/);
 assert.match(page,/aria-label=\{'Tambah '\+m\.name\}/);
 assert.match(page,/aria-label=\{'Kurangi '\+m\.name\}/);
 assert.match(page,/adjustGuestQuantity\(c,m\.id,-1\)/);
 assert.match(page,/adjustGuestQuantity\(c,m\.id,1\)/);
 assert.match(page,/!access&&\(itemCount>0\|\|stale\)/);
 assert.match(page,/if\(working\.current\|\|!catalog\|\|!room\|\|!access\|\|/);
 assert.match(page,/\{access&&<section className="fnb-guest-card"><h2><ShoppingBasket size=\{20\}\/> Pesanan baru/);
});
