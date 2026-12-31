export const APP_ORIGIN = 'https://app.baturaden25.com';
export const WA_ORIGIN = 'https://web.whatsapp.com';
export const ACTION = 'B25_OPEN_WHATSAPP_CHAT_V1';
export const MAX_DRAFT = 1500;
export function normalizePhone(value) {
  if (typeof value !== 'string' || !/^\+?[0-9\s().-]+$/.test(value.trim())) throw new Error('Nomor tidak valid.');
  let n=value.replace(/\D/g,'');
  if(n.startsWith('0'))n='62'+n.slice(1);
  else if(/^8[1-9]\d{7,12}$/.test(n))n='62'+n;
  if(!/^62[1-9]\d{7,12}$/.test(n))throw new Error('Nomor Indonesia tidak valid.');
  return n;
}
export function isWhatsApp(tab) {
  try{return Number.isInteger(tab.id)&&Number.isInteger(tab.windowId)&&new URL(tab.url).origin===WA_ORIGIN;}
  catch{return false;}
}
export async function inspect(api) {
  return (await api.tabs.query({url:WA_ORIGIN+'/*'})).filter(isWhatsApp).map(t=>({id:t.id,windowId:t.windowId}));
}
export function validateExternal(message,sender) {
  try {
    if(new URL(sender.url).origin!==APP_ORIGIN || (sender.origin!==undefined && sender.origin!==APP_ORIGIN) || (sender.frameId!==undefined && sender.frameId!==0))return null;
    if(!message || message.type!==ACTION || typeof message.phone!=='string' || !/^62[1-9]\d{7,12}$/.test(message.phone))return null;
    if(message.draft!==undefined && (typeof message.draft!=='string'||message.draft.length>MAX_DRAFT))return null;
    return {phone:message.phone,draft:message.draft};
  } catch{return null;}
}
export async function navigateExisting(api,expected,phone,draft) {
  const n=normalizePhone(phone);
  if(draft!==undefined && (typeof draft!=='string'||draft.length>MAX_DRAFT))throw new Error('Draf terlalu panjang.');
  const matches=await inspect(api);
  if(matches.length!==1||matches[0].id!==expected.id||matches[0].windowId!==expected.windowId)
    throw new Error('Jendela WhatsApp berubah atau tidak tunggal. Tidak ada jendela ditutup.');
  const current=await api.tabs.get(expected.id);
  if(!isWhatsApp(current)||current.windowId!==expected.windowId)throw new Error('Tab tujuan tidak dapat diverifikasi.');
  // Use the same percent-encoded text as the Management click-to-chat URL.
  // URLSearchParams serializes spaces as +; keep explicit %20 and preserve literal +.
  const url=WA_ORIGIN+'/send?phone='+n+(draft?'&text='+encodeURIComponent(draft):'');
  // Same existing tab only. No create, remove, scripting, read chat or auto-send.
  await api.tabs.update(expected.id,{url,active:true});
  return {windowId:expected.windowId,draftIncluded:Boolean(draft)};
}
export function makeExternalHandler(api) {
  let busy=false;
  return async (message,sender)=>{
    const input=validateExternal(message,sender);
    if(!input)return {ok:false,reason:'INVALID_REQUEST'};
    if(busy)return {ok:false,reason:'BUSY'};
    busy=true;
    try{
      const matches=await inspect(api);
      if(matches.length!==1)return {ok:false,reason:matches.length?'MULTIPLE_WINDOWS':'NO_WINDOW'};
      const result=await navigateExisting(api,matches[0],input.phone,input.draft);
      try{await api.windows.update(result.windowId,{focused:true});return {ok:true,focused:true,draftIncluded:result.draftIncluded};}
      catch{return {ok:true,focused:false,draftIncluded:result.draftIncluded};}
    }catch{return {ok:false,reason:'NAVIGATION_FAILED'};}
    finally{busy=false;}
  };
}
