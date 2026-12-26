import {useEffect,useState} from 'react';
import {signedPhoto} from '@/lib/fnb-guest';
export function FnbGuestPhoto({bucket,path,alt,className}:{bucket:string;path:string|null;alt:string;className?:string}){
 const [url,setUrl]=useState<string|null>(null);
 useEffect(()=>{let active=true;setUrl(null);if(!path)return;const refresh=()=>void signedPhoto(bucket,path).then(value=>{if(active)setUrl(value);}).catch(()=>{if(active)setUrl(null);});refresh();const timer=window.setInterval(refresh,240000);return()=>{active=false;window.clearInterval(timer);};},[bucket,path]);
 return url?<img src={url} alt={alt} className={className} loading="lazy" referrerPolicy="no-referrer" onError={()=>setUrl(null)}/>:null;
}
