export type NoticeStatus='pending'|'accepted'|'failed'|'not_sent'|'disabled';
export type EmployeeStatusEvent={id:string;employee_id:string;user_id:string;employee_code:string;employee_name:string;position:string;active:boolean;created_at:string;email_status:NoticeStatus};
export async function deliverStatusNotice(event:EmployeeStatusEvent,enabled:boolean,getEmail:()=>Promise<string>,send:(template:string,email:string,key:string)=>Promise<{sent:boolean}>):Promise<NoticeStatus>{
 if(event.email_status==='accepted')return 'accepted';
 if(!enabled)return 'disabled';
 try{const email=await getEmail();if(!email)return 'failed';return (await send(event.active?'employee-reactivated':'employee-deactivated',email,'b25-employee-status:'+event.id)).sent?'accepted':'not_sent';}catch{return 'failed';}
}
export async function notifyEmployeeStatus(event:EmployeeStatusEvent):Promise<NoticeStatus>{
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const status=await deliverStatusNotice(event,process.env['B25_EMPLOYEE_STATUS_EMAIL_ENABLED']==='true',async()=>{const {data,error}=await supabaseAdmin.auth.admin.getUserById(event.user_id);if(error)throw error;return data.user?.email??'';},async(template,email,key)=>{const {sendTemplateEmail}=await import('./send-email');return sendTemplateEmail(template,email,{idempotencyKey:key,replyTo:'hello@baturaden25.com',essential:true,templateData:{name:event.employee_name,employeeCode:event.employee_code,position:event.position,changedAt:event.created_at}});});
 const admin= supabaseAdmin as unknown as {rpc(name:string,args:Record<string,unknown>):Promise<{error:unknown}>};
 try{await admin.rpc('record_employee_account_status_email',{_event:event.id,_status:status});}catch{/* Status change is already committed; retry same idempotency key. */}
 return status;
}
