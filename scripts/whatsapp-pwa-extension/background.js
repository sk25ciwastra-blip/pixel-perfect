import {makeExternalHandler} from './core.js';
const handle=makeExternalHandler(chrome);
chrome.runtime.onMessageExternal.addListener((message,sender,respond)=>{
  handle(message,sender).then(respond,()=>respond({ok:false,reason:'NAVIGATION_FAILED'}));
  return true;
});
