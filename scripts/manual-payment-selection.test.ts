import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {choosePaymentMethods,amountAfterPaymentSwitch} from '../src/lib/payment-method-choice';
type Method='Cash'|'QRIS'|'Transfer';
test('every first selection is explicit and no amount is inherited from a default',()=>{
 for(const m of ['Cash','QRIS','Transfer'] as const){
  expect(choosePaymentMethods<Method>([],m,true)).toEqual([m]);
  expect(choosePaymentMethods<Method>([],m,false)).toEqual([m]);
  expect(amountAfterPaymentSwitch<Method>({},[],m,false)).toEqual({[m]:''});
 }
 expect(choosePaymentMethods<Method>(['Cash'],'QRIS',true)).toEqual(['Cash','QRIS']);
 expect(choosePaymentMethods<Method>(['Cash','QRIS'],'Transfer',true)).toEqual(['Cash','QRIS']);
 expect(choosePaymentMethods<Method>(['Cash','QRIS'],'QRIS',true)).toEqual(['Cash']);
});
test('all three booking payment entry points start empty and block unselected writes',()=>{
 const form=readFileSync('src/components/formulir-pemesanan.tsx','utf8');
 const dashboard=readFileSync('src/components/dashboard-booking-checkin.tsx','utf8');
 const booking=readFileSync('src/routes/booking.tsx','utf8');
 expect(form).toContain('useState<MetodePembayaran[]>([])');
 expect(form).toContain('(!isOffer && methods.length === 0)');
 expect(form).toContain('if (methods.length === 0)');
 expect(form).not.toContain("methods[0] ?? 'QRIS'");
 expect(form).toContain('if (isOffer) { await saveOffer(); return; }');
 expect(dashboard).toContain('useState<Method[]>([])');
 expect(dashboard).toContain('if (!methods.length)');
 expect(dashboard).toContain('disabled={busy || !methods.length');
 expect(booking).toContain('useState<MetodePembayaran[]>([])');
 expect(booking).toContain('if (!paymentMethods.length)');
 expect(booking).toContain('disabled={busy || !paymentMethods.length}');
 expect(booking).not.toContain("paymentMethods[0] ?? 'QRIS'");
 for(const source of [form,dashboard,booking]){
  expect(source).not.toMatch(/set(?:Payment)?Methods\(\['QRIS'\]\)/);
  expect(source).toContain('Pilih metode pembayaran sesuai transaksi nyata.');
 }
});
