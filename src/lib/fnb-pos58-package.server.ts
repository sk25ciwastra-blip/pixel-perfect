import {sign,type KeyObject} from 'node:crypto';
import {z} from 'zod';
const safeText=(max:number)=>z.string().trim().min(1).max(max).regex(/^[^\p{C}\p{Zl}\p{Zp}<>]+$/u);
const source=z.object({
 id:z.string().uuid(),kitchen_receipt_id:z.string().uuid(),order_id:z.string().uuid(),transaction_number:z.string().regex(/^BTRDFNB-\d{6,}$/),
 room_number:safeText(120),items:z.array(z.object({name:safeText(120),price:z.number().int().min(0).max(100000000),quantity:z.number().int().min(1).max(99)})).min(1).max(50),
 note:z.string().max(500),total:z.number().int().positive().max(495000000000),payment_method:z.enum(['CASH','QRIS']),
 paid_at:z.string().refine(v=>Number.isFinite(Date.parse(v))),paid_by_name:safeText(120),
});
export function validateFnbReceipt(raw:unknown){
 const s=source.parse(raw);
 if(s.items.reduce((n,i)=>n+i.price*i.quantity,0)!==s.total)throw Error('Rincian pembayaran F&B tidak cocok.');
 return s;
}
export function signFnbReceipt(raw:unknown,terminal:string,actor:string,request:string,kind:'PAYMENT'|'KITCHEN',key:KeyObject,now=Date.now()){
 const s=validateFnbReceipt(raw);
 const p=z.object({actor_id:z.string().uuid(),print_request_id:z.string().uuid(),terminal_id:z.string().regex(/^[A-Za-z0-9+/]{43}=$/),print_no:z.number().int().min(1).max(9999),kind:z.enum(['PAYMENT','KITCHEN'])}).parse(raw);
 if(p.actor_id!==actor||p.terminal_id!==terminal||p.print_request_id!==request||p.kind!==kind)throw Error('Binding cetak F&B tidak cocok.');
 const receiptId=kind==='PAYMENT'?s.id:s.kitchen_receipt_id;
 const payload={schema:'pos58-official-print-v1',layout:'fnb_order',terminal_id:terminal,receipt_id:receiptId,payment_id:receiptId,actor_id:actor,print_request_id:request,print_no:p.print_no,kind,
 transaction_number:s.transaction_number,room:s.room_number,paid_at:new Date(s.paid_at).toISOString(),paid_by_name:s.paid_by_name,method:s.payment_method,items:s.items,total:s.total,
 note:kind==='KITCHEN'?s.note.replace(/[\p{C}\p{Zl}\p{Zp}<>]/gu,' '):'',expires_at_ms:now+300000};
 const bytes=Buffer.from(JSON.stringify(payload),'utf8');
 if(bytes.length>10000)throw Error('Struk F&B terlalu panjang.');
 return ['B25POS58P1',bytes.toString('base64'),sign('RSA-SHA256',bytes,key).toString('base64')].join('.');
}

const serviceSource=z.object({
 ticket_id:z.string().uuid(),order_id:z.string().uuid(),kind:z.enum(['KITCHEN','DELIVERY']),
 transaction_number:z.string().regex(/^BTRDFNB-\d{6,}$/),room:safeText(120),guest_name:safeText(120),served_by:safeText(120),
 issued_at:z.string().refine(v=>Number.isFinite(Date.parse(v))),method:z.enum(['CASH','QRIS']),paid:z.boolean(),
 note:z.string().max(500),items:z.array(z.object({name:safeText(120),price:z.number().int().min(0).max(100000000),quantity:z.number().int().min(1).max(99)})).min(1).max(50),total:z.number().int().positive().max(495000000000)
});
export function validateFnbServiceTicket(raw:unknown){
 const s=serviceSource.parse(raw);
 if(s.items.reduce((n,i)=>n+i.price*i.quantity,0)!==s.total||(!s.paid&&s.method!=='CASH'))throw Error('Rincian tiket F&B tidak cocok.');
 return s;
}
export function signFnbServiceTicket(raw:unknown,terminal:string,actor:string,request:string,kind:'KITCHEN'|'DELIVERY',key:KeyObject,now=Date.now()){
 const s=validateFnbServiceTicket(raw);
 const p=z.object({actor_id:z.string().uuid(),print_request_id:z.string().uuid(),terminal_id:z.string().regex(/^[A-Za-z0-9+/]{43}=$/),print_no:z.number().int().min(1).max(9999)}).parse(raw);
 if(p.actor_id!==actor||p.terminal_id!==terminal||p.print_request_id!==request||s.kind!==kind||((p.print_no===1)!==(s.ticket_id===request)))throw Error('Binding tiket F&B tidak cocok.');
 const payload={schema:'pos58-official-print-v1',layout:'fnb_service_v2',terminal_id:terminal,receipt_id:s.ticket_id,payment_id:s.ticket_id,actor_id:actor,print_request_id:request,print_no:p.print_no,kind,
 transaction_number:s.transaction_number,room:s.room,guest_name:s.guest_name,issued_at:new Date(s.issued_at).toISOString(),served_by:s.served_by,method:s.method,paid:s.paid,items:s.items,total:s.total,
 note:s.note.replace(/[\p{C}\p{Zl}\p{Zp}<>]/gu,' '),expires_at_ms:now+300000};
 const bytes=Buffer.from(JSON.stringify(payload),'utf8');
 if(bytes.length>10000)throw Error('Tiket F&B terlalu panjang.');
 return ['B25POS58P1',bytes.toString('base64'),sign('RSA-SHA256',bytes,key).toString('base64')].join('.');
}
