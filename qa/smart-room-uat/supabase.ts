import {blocks,complete,channels,inc} from './state';
const ok=(data:any)=>Promise.resolve({data,error:null});
export const supabase={
 auth:{
   getUser:()=>ok({user:{id:'00000000-0000-4000-8000-000000000001'}}),
   onAuthStateChange:(cb:any)=>{queueMicrotask(()=>cb('INITIAL_SESSION',{user:{id:'00000000-0000-4000-8000-000000000001'}}));return {data:{subscription:{unsubscribe(){}}}};}
 },
 rpc:(name:string)=>{if(name==='get_booking_quote_minimum_dp')return ok([{minimum_dp_mode:'PERCENTAGE',minimum_dp_value:50}]);
   if(name==='direct_paid_reservation_ready')return ok(true);
   if(name==='search_reservation_guests')return ok([]);
   throw new Error('Unexpected RPC '+name);},
 from:(name:string)=>{if(name!=='transactions')throw new Error('Unexpected read '+name);
   const q={select:()=>q,in:()=>q,is:()=>q,order:()=>q,abortSignal:async()=>{inc();return {data:blocks,count:complete?blocks.length:blocks.length+1,error:null}}};return q;
 },
 channel:()=>{const c={refresh:undefined as any,status:undefined as any,on(_a:any,_b:any,fn:any){c.refresh=fn;return c},subscribe(fn:any){c.status=fn;channels.add(c);queueMicrotask(()=>fn('SUBSCRIBED'));return c}};return c;},
 removeChannel:(c:any)=>{channels.delete(c);return Promise.resolve('ok');},
};
