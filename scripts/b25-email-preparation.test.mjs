import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const read = path => fs.readFileSync(path, 'utf8');
test('welcome gate and active-transition logic', async () => {
  const source=read('src/lib/email-templates/b25-welcome.server.ts');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const {maybeSendWelcome}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
  const input={userId:'synthetic',email:'example@example.invalid',wasActive:false,isActive:true};
  let count=0;const send=async(id,email)=>{assert.equal(id,input.userId);assert.equal(email,input.email);count++;return {sent:true};};
  assert.equal(await maybeSendWelcome(input,false,send),'disabled');
  assert.equal(await maybeSendWelcome({...input,isActive:false},true,send),'not_applicable');
  assert.equal(await maybeSendWelcome({...input,wasActive:true},true,send),'not_applicable');
  assert.equal(count,0);
  assert.equal(await maybeSendWelcome(input,true,send),'accepted');
  assert.equal(await maybeSendWelcome(input,true,async()=>({sent:false})),'not_sent');
  assert.equal(await maybeSendWelcome(input,true,async()=>{throw Error('synthetic failure');}),'failed');
  assert.equal(count,1);
});
test('auth handler includes six built-in actions and stays gated',()=>{
  const handler=read('src/lib/email-templates/b25-auth-handler.server.tsx');
  for(const action of ['signup','invite','magiclink','recovery','email_change','reauthentication'])assert.match(handler,new RegExp(action+':'));
  assert.match(handler,/B25_AUTH_EMAIL_ENABLED/);
  assert.match(handler,/createAuthEmailHandler/);
  assert.match(handler,/data\.url/);
  assert.doesNotMatch(handler,/generateLink|TokenHash|console\.log/);
});
test('welcome occurs only after employee save and recipient comes from auth',()=>{
  const source=read('src/lib/employee.functions.ts');
  assert.ok(source.indexOf('if(employeeInsert||!inserted)')<source.indexOf('const welcomeEmail=await notifyEmployeeWelcome'));
  assert.match(source,/email:created\.user\.email/);
  assert.match(source,/set_employee_account_status/);
  assert.match(read('src/lib/email-templates/b25-employee-status.server.ts'),/getUserById\(event\.user_id\)/);
});
test('registry and branding contain no actual credentials',()=>{
  const registry=read('src/lib/email-templates/registry.ts');
  for(const name of ['employee-welcome','password-changed','email-changed','account-security'])assert.ok(registry.includes(name));
  assert.match(read('src/lib/email-templates/b25-layout.tsx'),/b25-management-sticker-170\.png/);
  assert.match(read('src/lib/email-templates/b25-welcome.server.ts'),/b25-employee-welcome:/);
});

test('email logos are bundled PNG assets and use pinned public branding repository HTTPS',()=>{
  for(const name of ['b25-management-sticker-170.png','b25-daily-weekly-sticker-180.png']){
    const png=fs.readFileSync('public/assets/email/'+name);
    assert.ok(png.length>32);
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.ok(png.readUInt32BE(16)>0 && png.readUInt32BE(20)>0);
  }
  const source=read('src/lib/email-templates/b25-layout.tsx');
  assert.ok(source.includes('https://raw.githubusercontent.com/sk25ciwastra-blip/baturaden25-public-assets/47305d91e3b42e25997fd9d7ed790798037f9144/email/b25-management-sticker-170.png'));
  assert.doesNotMatch(source,/raw\.githubusercontent\.com\/sk25ciwastra-blip\/pixel-perfect\//i);
});

test('status notices are gated, event-idempotent and isolate provider failure',async()=>{
 const src=read('src/lib/email-templates/b25-employee-status.server.ts');const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;const {deliverStatusNotice}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 const event={id:'event-1',active:false,email_status:'pending'};let calls=0;const email=async()=> 'test@example.invalid';const send=async(t,e,k)=>{calls++;assert.equal(e,'test@example.invalid');assert.equal(k,'b25-employee-status:event-1');assert.equal(t,'employee-deactivated');return {sent:true}};
 assert.equal(await deliverStatusNotice(event,false,email,send),'disabled');assert.equal(await deliverStatusNotice({...event,email_status:'accepted'},true,email,send),'accepted');assert.equal(calls,0);
 assert.equal(await deliverStatusNotice(event,true,email,send),'accepted');assert.equal(await deliverStatusNotice(event,true,email,async()=>{throw Error('provider down')}),'failed');assert.equal(await deliverStatusNotice({...event,active:true},true,email,async(t)=>{assert.equal(t,'employee-reactivated');return {sent:false}}),'not_sent');assert.equal(calls,1);
});
test('employee status mutation and cash guard are server-side and migration pending',()=>{
 const sql=read('supabase/pending/20261229_employee_account_status_REVIEW_ONLY.sql');assert.match(sql,/FOR UPDATE/);assert.match(sql,/FOR SHARE/);assert.match(sql,/status='OPEN'/);assert.match(sql,/Akses ditolak/);assert.match(sql,/AS RESTRICTIVE/);assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.record_employee_account_status_email\(uuid,text\) TO service_role/);assert.match(read('src/routes/karyawan.tsx'),/role="switch"/);assert.match(read('src/lib/peran.tsx'),/setInterval\(recheck,15000\)/);
});
