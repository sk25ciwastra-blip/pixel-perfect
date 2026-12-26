import {createServerFn} from '@tanstack/react-start';
import {getRequest} from '@tanstack/react-start/server';
import {z} from 'zod';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
export const downloadFnbPhysical=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .validator(z.object({orderId:z.string().uuid(),requestKey:z.string().uuid(),kind:z.enum(['PAYMENT','KITCHEN'])}).strict())
 .handler(async({data,context})=>{
  const origin=process.env['POS58_OFFICIAL_PHYSICAL_ORIGIN'],key=process.env['POS58_OFFICIAL_PHYSICAL_PRIVATE_KEY_PEM'],bindings=process.env['POS58_OFFICIAL_PHYSICAL_BINDINGS'];
  if(process.env['POS58_FNB_PHYSICAL_ENABLED']!=='true'||process.env['POS58_OFFICIAL_PHYSICAL_ENABLED']!=='true'||process.env['POS58_OFFICIAL_PHYSICAL_OWNER_APPROVED']!=='true'||process.env['POS58_OFFICIAL_RPC_REVIEWED']!=='true'||!origin||new URL(getRequest().url).origin!==origin||!key||!bindings)throw Error('Cetak POS58 F&B belum diaktifkan Owner.');
  const paired=z.record(z.string().uuid(),z.string().regex(/^[A-Za-z0-9+/]{43}=$/)).parse(JSON.parse(bindings));
  const terminal=Object.hasOwn(paired,context.userId)?paired[context.userId]:undefined;
  if(!terminal)throw Error('Terminal POS58 belum dipasangkan dengan petugas ini.');
  const {readPos58PrivateKey}=await import('./pos58-official-package.server');
  const {validateFnbReceipt,signFnbReceipt}=await import('./fnb-pos58-package.server');
  const signingKey=readPos58PrivateKey(key);
  const client=context.supabase as unknown as {rpc(name:string,args:Record<string,unknown>):Promise<{data:unknown;error:unknown}>};
  const snapshot=await client.rpc('fnb_receipt_data',{_order:data.orderId});
  if(snapshot.error||!snapshot.data)throw Error('Bukti pembayaran F&B belum tersedia.');
  const s=validateFnbReceipt(snapshot.data);
  if(s.order_id!==data.orderId)throw Error('Pesanan cetak tidak cocok.');
  // Check the maximum size and text constraints before reserving a print ordinal.
  signFnbReceipt({...snapshot.data as object,actor_id:context.userId,print_request_id:data.requestKey,terminal_id:terminal,print_no:9999,kind:data.kind},terminal,context.userId,data.requestKey,data.kind,signingKey);
  const prepared=await client.rpc('fnb_prepare_receipt',{_order:data.orderId,_kind:data.kind,_request:data.requestKey,_terminal:terminal});
  if(prepared.error||!prepared.data)throw Error('Permintaan cetak belum terkonfirmasi. Gunakan permintaan yang sama.');
  const bound=validateFnbReceipt(prepared.data);
  if(bound.order_id!==data.orderId||bound.id!==s.id||bound.kitchen_receipt_id!==s.kitchen_receipt_id)throw Error('Pesanan cetak tidak cocok.');
  return {contents:signFnbReceipt(prepared.data,terminal,context.userId,data.requestKey,data.kind,signingKey)};
 });

export const downloadFnbServicePhysical=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .validator(z.object({orderId:z.string().uuid(),requestKey:z.string().uuid(),kind:z.enum(['KITCHEN','DELIVERY']),copy:z.boolean()}).strict())
 .handler(async({data,context})=>{
  const origin=process.env['POS58_OFFICIAL_PHYSICAL_ORIGIN'],key=process.env['POS58_OFFICIAL_PHYSICAL_PRIVATE_KEY_PEM'],bindings=process.env['POS58_OFFICIAL_PHYSICAL_BINDINGS'];
  if(process.env['POS58_FNB_PHYSICAL_ENABLED']!=='true'||process.env['POS58_OFFICIAL_PHYSICAL_ENABLED']!=='true'||process.env['POS58_OFFICIAL_PHYSICAL_OWNER_APPROVED']!=='true'||process.env['POS58_OFFICIAL_RPC_REVIEWED']!=='true'||!origin||new URL(getRequest().url).origin!==origin||!key||!bindings)throw Error('Cetak POS58 F&B belum diaktifkan Owner.');
  const paired=z.record(z.string().uuid(),z.string().regex(/^[A-Za-z0-9+/]{43}=$/)).parse(JSON.parse(bindings));
  const terminal=Object.hasOwn(paired,context.userId)?paired[context.userId]:undefined;
  if(!terminal)throw Error('Terminal POS58 belum dipasangkan dengan petugas ini.');
  const {readPos58PrivateKey}=await import('./pos58-official-package.server');
  const {validateFnbServiceTicket,signFnbServiceTicket}=await import('./fnb-pos58-package.server');
  const signingKey=readPos58PrivateKey(key);
  const client=context.supabase as unknown as {rpc(name:string,args:Record<string,unknown>):Promise<{data:unknown;error:unknown}>};
  const snapshot=await client.rpc('fnb_service_ticket_data',{_order:data.orderId,_kind:data.kind});
  if(snapshot.error||!snapshot.data)throw Error('Tiket F&B belum tersedia.');
  const s=validateFnbServiceTicket(snapshot.data);
  if(s.order_id!==data.orderId||s.kind!==data.kind||((s.ticket_id===data.requestKey)===data.copy))throw Error('Binding pesanan tidak cocok.');
  signFnbServiceTicket({...snapshot.data as object,actor_id:context.userId,print_request_id:data.requestKey,terminal_id:terminal,print_no:data.copy?9999:1},terminal,context.userId,data.requestKey,data.kind,signingKey);
  const prepared=await client.rpc('fnb_prepare_service_ticket',{_order:data.orderId,_kind:data.kind,_request:data.requestKey,_terminal:terminal,_copy:data.copy});
  if(prepared.error||!prepared.data)throw Error('Permintaan cetak belum terkonfirmasi. Periksa antrean; gunakan permintaan yang sama.');
  const bound=validateFnbServiceTicket(prepared.data);
  if(bound.order_id!==s.order_id||bound.ticket_id!==s.ticket_id||bound.kind!==s.kind)throw Error('Binding pesanan tidak cocok.');
  return {contents:signFnbServiceTicket(prepared.data,terminal,context.userId,data.requestKey,data.kind,signingKey)};
 });
