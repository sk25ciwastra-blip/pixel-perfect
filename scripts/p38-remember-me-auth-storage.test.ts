import {test,expect} from 'bun:test';
import {readFileSync} from 'node:fs';
import {createRememberMeAuthStorage} from '../src/lib/remember-me-auth-storage';
import type {PreviewAuthStorage} from '../src/integrations/supabase/previewAuthStorage';

const SESSION_KEY='sb-operational-staging-auth-token';
const CODE_VERIFIER=SESSION_KEY+'-code-verifier';

function stringStore(){
  const rows=new Map<string,string>();
  return {
    rows,
    getItem:(key:string)=>rows.get(key)??null,
    setItem:(key:string,value:string)=>{rows.set(key,value);},
    removeItem:(key:string)=>{rows.delete(key);},
  };
}
function asyncBroker(){
  const data=stringStore();
  const requests:{method:string,key:string}[]=[];
  const persistent:PreviewAuthStorage={
    async getItem(key){requests.push({method:'get',key});return data.getItem(key);},
    async setItem(key,value){requests.push({method:'set',key});data.setItem(key,value);},
    async removeItem(key){requests.push({method:'remove',key});data.removeItem(key);},
  };
  return {persistent,data,requests};
}
test('default checked mode restores existing Supabase session and Lovable broker',async()=>{
  const broker=asyncBroker(),local=stringStore(),tab=stringStore();
  broker.data.setItem(SESSION_KEY,'existing-access-and-refresh-token-json');
  const storage=createRememberMeAuthStorage({persistent:broker.persistent,local,tab,sessionKey:SESSION_KEY});
  expect(storage.rememberMe()).toBe(true);
  expect(await storage.storage.getItem(SESSION_KEY)).toBe('existing-access-and-refresh-token-json');
  expect(broker.requests.some(r=>r.method==='get'&&r.key===SESSION_KEY)).toBe(true);
  expect(tab.getItem(SESSION_KEY)).toBe(null);
});
test('unchecked mode is tab-only; does not send tokens to the editor broker',async()=>{
  const broker=asyncBroker(),local=stringStore(),tab=stringStore();
  broker.data.setItem(SESSION_KEY,'stale-persistent-session');
  const auth=createRememberMeAuthStorage({persistent:broker.persistent,local,tab,sessionKey:SESSION_KEY});
  await auth.setRememberMe(false);
  expect(local.getItem('b25-remember-session-v1')).toBe('0');
  expect(broker.data.getItem(SESSION_KEY)).toBe(null);
  await auth.storage.setItem(SESSION_KEY,'temporary-guest-session');
  expect(tab.getItem(SESSION_KEY)).toBe('temporary-guest-session');
  expect(broker.data.getItem(SESSION_KEY)).toBe(null);
  const tabRefresh=createRememberMeAuthStorage({persistent:broker.persistent,local,tab,sessionKey:SESSION_KEY});
  expect(tabRefresh.rememberMe()).toBe(false);
  expect(await tabRefresh.storage.getItem(SESSION_KEY)).toBe('temporary-guest-session');
  const newTab=createRememberMeAuthStorage({persistent:broker.persistent,local,tab:stringStore(),sessionKey:SESSION_KEY});
  expect(await newTab.storage.getItem(SESSION_KEY)).toBe(null);
  expect(broker.requests.filter(x=>x.method==='set'&&x.key===SESSION_KEY)).toHaveLength(0);
});
test('toggling back to checked mode discards old tab session and persists the new one',async()=>{
  const broker=asyncBroker(),local=stringStore(),tab=stringStore();
  const auth=createRememberMeAuthStorage({persistent:broker.persistent,local,tab,sessionKey:SESSION_KEY});
  await auth.setRememberMe(false);
  await auth.storage.setItem(SESSION_KEY,'short-session');
  await auth.setRememberMe(true);
  expect(local.getItem('b25-remember-session-v1')).toBe('1');
  expect(tab.getItem(SESSION_KEY)).toBe(null);
  await auth.storage.setItem(SESSION_KEY,'persisted-session');
  expect(broker.data.getItem(SESSION_KEY)).toBe('persisted-session');
  const reopened=createRememberMeAuthStorage({persistent:broker.persistent,local,tab:stringStore(),sessionKey:SESSION_KEY});
  expect(await reopened.storage.getItem(SESSION_KEY)).toBe('persisted-session');
});
test('signout revokes both temporary and persistent token stores',async()=>{
  const broker=asyncBroker(),local=stringStore(),tab=stringStore();
  const auth=createRememberMeAuthStorage({persistent:broker.persistent,local,tab,sessionKey:SESSION_KEY});
  await auth.setRememberMe(false);
  await auth.storage.setItem(SESSION_KEY,'tab-session');
  broker.data.setItem(SESSION_KEY,'old-broker-token');
  await auth.storage.removeItem(SESSION_KEY);
  expect(tab.getItem(SESSION_KEY)).toBe(null);
  expect(broker.data.getItem(SESSION_KEY)).toBe(null);
});
test('password-recovery PKCE verifier remains shareable between tabs',async()=>{
  const broker=asyncBroker(),local=stringStore(),tab=stringStore();
  const auth=createRememberMeAuthStorage({persistent:broker.persistent,local,tab,sessionKey:SESSION_KEY});
  await auth.setRememberMe(false);
  await auth.storage.setItem(CODE_VERIFIER,'pkce-verifier-no-password');
  expect(broker.data.getItem(CODE_VERIFIER)).toBe('pkce-verifier-no-password');
  const openedFromMail=createRememberMeAuthStorage({persistent:broker.persistent,local,tab:stringStore(),sessionKey:SESSION_KEY});
  expect(await openedFromMail.storage.getItem(CODE_VERIFIER)).toBe('pkce-verifier-no-password');
  await openedFromMail.storage.removeItem(CODE_VERIFIER);
  expect(broker.data.getItem(CODE_VERIFIER)).toBe(null);
});
test('when sessionStorage is blocked, an unchecked session stays only in memory',async()=>{
  const broker=asyncBroker(),local=stringStore();
  const auth=createRememberMeAuthStorage({persistent:broker.persistent,local,sessionKey:SESSION_KEY});
  await auth.setRememberMe(false);
  await auth.storage.setItem(SESSION_KEY,'memory-only-session');
  expect(await auth.storage.getItem(SESSION_KEY)).toBe('memory-only-session');
  expect(broker.data.getItem(SESSION_KEY)).toBe(null);
  const reloaded=createRememberMeAuthStorage({persistent:broker.persistent,local,sessionKey:SESSION_KEY});
  expect(await reloaded.storage.getItem(SESSION_KEY)).toBe(null);
});
test('real login checkbox is accessible, switchable, and has no new employee invitation card',()=>{
  const route=readFileSync('src/routes/auth.tsx','utf8');
  const client=readFileSync('src/integrations/supabase/client.ts','utf8');
  const authStorage=readFileSync('src/lib/remember-me-auth-storage.ts','utf8');
  expect(route).toContain('id="login-remember-me" type="checkbox"');
  expect(route).toContain('checked={rememberMe}');
  expect(route).toContain('onChange={event=>setRememberMe(event.target.checked)}');
  expect(route).toContain('await configureRememberMeLogin(rememberMe)');
  expect(route.indexOf('await configureRememberMeLogin(rememberMe)')).toBeLessThan(route.indexOf('supabase.auth.signInWithPassword'));
  expect(route).toContain('Tetap masuk saat aplikasi dibuka kembali');
  expect(route).toContain('Sesi hanya tersimpan selama tab ini terbuka.');
  expect(route).not.toContain('Baru bergabung?');
  expect(route).not.toContain('Periksa email undangan');
  expect(client).toContain('storage: rememberMeAuthStorage(SUPABASE_URL)');
  expect(client).toContain('persistSession: true');
  expect(authStorage).toContain('brokeredPreviewStorage()');
  expect(authStorage).toContain('window.sessionStorage');
  expect(authStorage).toContain('window.localStorage');
  expect(authStorage).not.toContain('setItem(\'password\'');
});
