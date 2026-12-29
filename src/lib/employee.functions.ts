import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
export const createEmployee = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((data:{name:string;email:string;password:string;active?:boolean;position:'receptionist'|'housekeeping'|'supervisor'|'inspector'|'investor'})=>data).handler(async ({data,context})=>{
 const {data:owner,error:roleError}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'owner'});
 if(roleError||!owner)throw new Error('Akses ditolak');
 if(!data.name.trim()||!/^\S+@\S+\.\S+$/.test(data.email)||data.password.length<8)throw new Error('Periksa data karyawan.');
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data:created,error}=await supabaseAdmin.auth.admin.createUser({email:data.email,password:data.password,email_confirm:true});
 if(error||!created.user)throw new Error(error?.message??'Gagal membuat akun');
 const id=created.user.id;
 // Server-only allocator: PostgreSQL sequence never reuses an issued number,
 // even when a DEMO employee is deleted or concurrent registrations occur.
 // Its installation is a separate guarded LIVE migration, not a client fallback.
 const sequenceClient = supabaseAdmin as unknown as {
   rpc: (name: 'allocate_b25_employee_id') => Promise<{
     data: string | null; error: { message: string } | null;
   }>;
 };
 const {data:employeeId,error:idError}=await sequenceClient.rpc('allocate_b25_employee_id');
 if(idError || !employeeId || !/^B25EMP-\d{3,}$/.test(employeeId)){
   await supabaseAdmin.auth.admin.deleteUser(id);
   throw new Error('Penomoran ID karyawan belum siap. Akun tidak disimpan.');
 }
 const {error:roleInsert}=await supabaseAdmin.from('user_roles').insert({user_id:id,role:'employee'});
 const {data:inserted,error:employeeInsert}=roleInsert?{data:null,error:roleInsert}:await supabaseAdmin.from('employees').insert({user_id:id,name:data.name.trim(),employee_id:employeeId,position:data.position,active:data.active??true}).select('id').single();
 if(employeeInsert||!inserted){await supabaseAdmin.auth.admin.deleteUser(id);throw new Error(employeeInsert?.message??'Gagal menyimpan karyawan')}
 const {notifyEmployeeWelcome}=await import('./email-templates/b25-welcome.server');
 const welcomeEmail=await notifyEmployeeWelcome({userId:id,email:created.user.email??'',wasActive:false,isActive:data.active??true});
 return {ok:true,id:inserted.id,employeeId,welcomeEmail};
});
export const manageEmployee = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((data:{id:string;name:string;position:'receptionist'|'housekeeping'|'supervisor'|'inspector'|'investor';active:boolean})=>{ if ('password' in data) throw new Error('Owner tidak dapat mengganti kata sandi karyawan.'); return data; }).handler(async ({data,context})=>{
 const {data:owner}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'owner'});
 if(!owner)throw new Error('Akses ditolak');
 const {data:employee,error:readError}=await context.supabase.from('employees').select('user_id,active').eq('id',data.id).single();
 if(readError||!employee)throw new Error('Karyawan tidak ditemukan');
 if(!data.name.trim())throw new Error('Periksa data karyawan.');
 const {data:saved,error}=await context.supabase.from('employees').update({name:data.name.trim(),position:data.position}).eq('id',data.id).eq('active',data.active).select('id').maybeSingle();
 if(error||!saved)throw new Error('Data atau status karyawan berubah. Muat ulang daftar.');
 return {ok:true};
});

function statusInput(data:{id:string;active:boolean;expectedActive:boolean}){
 if(!/^[0-9a-f-]{36}$/i.test(data.id)||typeof data.active!=='boolean'||typeof data.expectedActive!=='boolean'||data.active===data.expectedActive)throw new Error('Permintaan status tidak valid.');return data;
}
export const setEmployeeAccountStatus=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(statusInput).handler(async({data,context})=>{
 const {data:owner,error:roleError}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'owner'});
 if(roleError||!owner)throw new Error('Akses ditolak.');
 const client=context.supabase as unknown as {rpc(name:string,args:Record<string,unknown>):Promise<{data:import('./email-templates/b25-employee-status.server').EmployeeStatusEvent|null;error:{message:string;code?:string}|null}>};
 const {data:event,error}=await client.rpc('set_employee_account_status',{_id:data.id,_expected_active:data.expectedActive,_active:data.active});
 if(error||!event)throw new Error(error?.code==='PGRST202'?'Fungsi perubahan status belum diaktifkan.':error?.message??'Status belum dapat dipastikan.');
 let emailStatus:import('./email-templates/b25-employee-status.server').NoticeStatus='failed';
 try{const {notifyEmployeeStatus}=await import('./email-templates/b25-employee-status.server');emailStatus=await notifyEmployeeStatus(event);}catch{/* Never roll back a committed deactivation for email failure. */}
 return {active:event.active,emailStatus};
});
export const resendEmployeeStatusNotice=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((data:{id:string})=>{if(!/^[0-9a-f-]{36}$/i.test(data.id))throw new Error('ID tidak valid.');return data;}).handler(async({data,context})=>{
 const {data:owner,error:roleError}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'owner'});if(roleError||!owner)throw new Error('Akses ditolak.');
 const client=context.supabase as unknown as {rpc(name:string,args:Record<string,unknown>):Promise<{data:import('./email-templates/b25-employee-status.server').EmployeeStatusEvent|null;error:{message:string}|null}>};
 const {data:event,error}=await client.rpc('read_employee_account_status_event',{_employee_id:data.id});if(error||!event)throw new Error('Belum ada perubahan status akun yang dapat dikirim ulang.');
 const {notifyEmployeeStatus}=await import('./email-templates/b25-employee-status.server');return {emailStatus:await notifyEmployeeStatus(event)};
});
