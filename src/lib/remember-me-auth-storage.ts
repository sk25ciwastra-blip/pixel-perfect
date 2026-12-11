import {brokeredPreviewStorage,type PreviewAuthStorage} from '@/integrations/supabase/previewAuthStorage';

/**
 * "Ingat saya" controls Supabase's *session*, not credentials.
 *
 * Persistent: keep using the existing Lovable-preview auth broker/localStorage
 * so sign-in works in published apps and in editor preview.
 * Temporary: put the auth session in this tab's sessionStorage (or memory if
 * storage is blocked). The editor broker must never receive a temporary token.
 *
 * PKCE code verifiers are kept with the existing persistent broker even when
 * not remembering, otherwise a recovery email opened in another tab could
 * invalidate the password-reset flow.
 */
const PREFERENCE_KEY='b25-remember-session-v1';

type WritableStorage = Pick<Storage,'getItem'|'setItem'|'removeItem'>;

function readPreference(storage:WritableStorage|undefined):boolean {
  try { return storage?.getItem(PREFERENCE_KEY)!=='0'; }
  catch { return true; }
}

export function getRememberMePreference():boolean {
  if(typeof window==='undefined')return true;
  try { return readPreference(window.localStorage); }
  catch { return true; }
}

function safeStorage(get:()=>Storage):WritableStorage|undefined {
  try { const store=get();store.getItem('__b25_auth_storage_check__');return store; }
  catch { return undefined; }
}

function authSessionKey(url:string):string {
  // Supabase JS default for this existing client: sb-<project-ref>-auth-token.
  // Preserve this key to avoid logging out employees who were already signed in.
  return `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
}

export function createRememberMeAuthStorage({
  persistent,local,tab,sessionKey,
}:{
  persistent:PreviewAuthStorage;
  local?:WritableStorage;
  tab?:WritableStorage;
  sessionKey:string;
}) {
  let remember=readPreference(local);
  const cached=new Map<string,string>();
  const sessionKeys=new Set<string>([sessionKey]);

  function isSessionKey(key:string) {
    // Other keys such as the PKCE code verifier must retain their own lifecycle.
    const matches=key===sessionKey||key===sessionKey+'-user';
    if(matches)sessionKeys.add(key);
    return matches;
  }

  const temporary={
    getItem(key:string):string|null {
      try {return tab?.getItem(key)??cached.get(key)??null;}
      catch{return cached.get(key)??null;}
    },
    setItem(key:string,value:string):void {
      cached.set(key,value);
      try{tab?.setItem(key,value);}catch{/* memory fallback */}
    },
    removeItem(key:string):void {
      cached.delete(key);
      try{tab?.removeItem(key);}catch{/* memory fallback */}
    },
  };

  const storage:PreviewAuthStorage={
    getItem(key) {
      if(!isSessionKey(key)||remember)return persistent.getItem(key);
      return temporary.getItem(key);
    },
    setItem(key,value) {
      if(!isSessionKey(key)||remember)return persistent.setItem(key,value);
      return temporary.setItem(key,value);
    },
    async removeItem(key) {
      // Even on a temporary login, clear any previously brokered token so
      // it cannot resurrect from another editor tab after sign-out.
      temporary.removeItem(key);
      await persistent.removeItem(key);
    },
  };

  async function setRememberMe(value:boolean):Promise<void> {
    remember=value;
    try{local?.setItem(PREFERENCE_KEY,value?'1':'0');}catch{/* memory preference */}
    if(value){
      // Never leave a previous short-lived session in sessionStorage.
      for(const key of sessionKeys)temporary.removeItem(key);
    }else{
      // Revoke stale persistent tokens, including the Lovable editor broker.
      // Do this BEFORE password sign-in so a temporary token is never brokered.
      for(const key of sessionKeys)await persistent.removeItem(key);
    }
  }
  return {storage,setRememberMe,rememberMe:()=>remember};
}

type RememberMeAdapter=ReturnType<typeof createRememberMeAuthStorage>;
let adapter:RememberMeAdapter|undefined;

export function rememberMeAuthStorage(supabaseUrl:string):PreviewAuthStorage|undefined {
  if(typeof window==='undefined')return undefined;
  if(!adapter){
    const persistent=brokeredPreviewStorage();
    if(!persistent)return undefined;
    adapter=createRememberMeAuthStorage({
      persistent,
      local:safeStorage(()=>window.localStorage),
      tab:safeStorage(()=>window.sessionStorage),
      sessionKey:authSessionKey(supabaseUrl),
    });
  }
  return adapter.storage;
}

/** Call just before signInWithPassword; never store or copy the password. */
export async function prepareRememberMeLogin(value:boolean,supabaseUrl:string):Promise<void> {
  rememberMeAuthStorage(supabaseUrl);
  if(!adapter)throw new Error('Penyimpanan sesi tidak tersedia.');
  await adapter.setRememberMe(value);
}
