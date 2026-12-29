import {rpc} from '@/lib/data-live';
import {supabase} from '@/integrations/supabase/client';
export const FNB_GUEST_PATH='/pesan-dapur';
export const money=(n:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
export const validImage=(file:File)=>['image/png','image/jpeg','image/webp'].includes(file.type)&&file.size>0&&file.size<=2*1024*1024;
export const errorMessage=(e:unknown)=>e instanceof Error?e.message:'Tindakan belum dapat diselesaikan.';
export async function fnbCall<T>(name:string,args?:Record<string,unknown>):Promise<T>{
 const {data,error}=await rpc(name,args);if(error)throw new Error(error.message);if(data==null)throw new Error('Data F&B belum tersedia.');return data as T;
}
export async function signedPhoto(bucket:string,path:string){
 const {data,error}=await supabase.storage.from(bucket).createSignedUrl(path,300);
 if(error||!data?.signedUrl)throw new Error('Gambar belum tersedia.');
 return data.signedUrl;
}
export type GuestMenu={id:string;name:string;category:string;description:string;price:number;revision:string;status:'AVAILABLE'|'SOLD_OUT';photo_path:string|null};
export type GuestCatalog={room_number:string;accepting_orders:boolean;cash_on_delivery?:boolean;room_qr_enabled?:boolean;eta_minutes:number|null;qris_path:string|null;menu:GuestMenu[]};
export type GuestStatus='WAITING_PAYMENT'|'RECEIVED'|'PREPARING'|'READY'|'COMPLETE'|'CANCELLED';
export type GuestOrder={id:string;request_id:string;status:GuestStatus;transaction_number?:string|null;paid?:boolean;total:number;items:{name:string;price:number;quantity:number}[];note:string;method:'CASH'|'QRIS';proof_path:string|null;proof_received:boolean;feedback:string|null;created_at:string};
export type GuestStaffDetail={id:string;method:'CASH'|'QRIS';proof_path:string|null;feedback:string|null};
export type GuestStaffContext={room_qr_enabled?:boolean;general_qr_enabled?:boolean;rooms:{id:string;room_number:string}[];stays:{id:string;room_id:string;room_number:string;guest_name:string;access_expires:string|null}[];settings:{accepting_orders:boolean;eta_minutes:number|null;qris_path:string|null};guest_orders:GuestStaffDetail[]};
