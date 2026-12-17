import {test,expect} from 'bun:test';
import {selectSupplementalPayments,type SupplementalKind} from '../src/lib/supplemental-payment-proof';
import type {ConfirmationDocument} from '../src/lib/payment-confirmation-actions';
const ids=['p1','p2'];
function fixture(kind:SupplementalKind){return {transactionId:'tx',transactionNumber:'TRX',history:[{id:'base',type:'payment',amount:80000},{id:'p1',type:'payment',chargeKind:kind,chargeEventId:'event',amount:10000},{id:'p2',type:'payment',chargeKind:kind,chargeEventId:'event',amount:15000}]} as unknown as ConfirmationDocument;}
for(const kind of ['room_transfer','extra_guest','extend','overtime'] as const){
  test(kind+' split tender excludes old rent and requires exact event',()=>{
    const d=fixture(kind);const p={transactionId:'tx',transactionNumber:'TRX',paymentIds:ids,kind,chargeTotal:25000};
    expect(selectSupplementalPayments(d,p).map(x=>x.id)).toEqual(ids);
    for(const bad of [{...p,paymentIds:['p1'],chargeTotal:10000},{...p,paymentIds:['base','p2'],chargeTotal:95000},{...p,paymentIds:['p1','p1'],chargeTotal:20000},{...p,chargeTotal:0},{...p,transactionId:'other'},{...p,chargeTotal:25001}])
      expect(()=>selectSupplementalPayments(d,bad)).toThrow();
  });
}
