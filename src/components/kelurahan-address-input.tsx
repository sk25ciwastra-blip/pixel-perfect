import {useEffect,useId,useState,type KeyboardEvent} from 'react';
import {MapPin, LoaderCircle} from 'lucide-react';
import {findKelurahan, type KelurahanSuggestion} from '@/lib/kelurahan-suggestions';
import {formatGuestAddress} from '@/lib/guest-entry-format';

export function KelurahanAddressInput({
  value, onChange, onBlurValue, inputId, readOnly=false, className='',
}: {
  value:string; onChange:(value:string)=>void; onBlurValue?:(value:string)=>void;
  inputId?:string; readOnly?:boolean; className?:string;
}) {
  const id=useId();
  const [focused,setFocused]=useState(false);
  const [items,setItems]=useState<KelurahanSuggestion[]>([]);
  const [active,setActive]=useState(-1);
  const [loading,setLoading]=useState(false);
  useEffect(()=>{
    if(!focused||readOnly||value.trim().length<2||value.includes(',')){
      setItems([]);setLoading(false);return;
    }
    let live=true;
    const timer=window.setTimeout(()=>{
      setLoading(true);
      void findKelurahan(value).then(rows=>{
        if(live){setItems(rows);setActive(-1);}
      }).catch(()=>{if(live)setItems([]);}).finally(()=>{if(live)setLoading(false);});
    },150);
    return()=>{live=false;window.clearTimeout(timer);};
  },[value,focused,readOnly]);
  const expanded=focused&&items.length>0;
  const choose=(item:KelurahanSuggestion)=>{
    onChange(formatGuestAddress(item.label));
    setItems([]);setFocused(false);setActive(-1);
  };
  const keyDown=(event:KeyboardEvent<HTMLInputElement>)=>{
    if(event.key==='Escape'){setFocused(false);return;}
    if(!expanded)return;
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();
      setActive(index=>event.key==='ArrowDown'?(index+1)%items.length:(index+items.length-1)%items.length);
    }
    if(event.key==='Enter'&&items[active]){
      event.preventDefault();choose(items[active]);
    }
  };
  return <div className="ci-kelurahan-autocomplete">
    <div className="ci-kelurahan-input-wrap">
      <input id={inputId} required maxLength={500} autoComplete="off" autoCapitalize="words" data-auto-capitalize="words" value={value}
        readOnly={readOnly} className={className}
        placeholder="Cari kelurahan atau kecamatan"
        role="combobox" aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={expanded?id:undefined}
        aria-activedescendant={expanded&&active>=0?id+'-'+active:undefined}
        onFocus={()=>{if(!readOnly)setFocused(true);}}
        onKeyDown={keyDown}
        onBlur={(event)=>{
          if(!event.currentTarget.parentElement?.parentElement?.contains(event.relatedTarget)){
            setFocused(false);
            if(!readOnly)(onBlurValue ?? onChange)(formatGuestAddress(value));
          }
        }}
        onChange={event=>{onChange(event.target.value);setItems([]);setActive(-1);setFocused(true);}}
      />
      {loading&&<LoaderCircle className="ci-kelurahan-loading" aria-label="Memuat saran kelurahan"/>}
    </div>
    {expanded&&<ul id={id} role="listbox" aria-label="Saran kelurahan, desa, atau kecamatan"
      className="ci-kelurahan-options">
      {items.map((item,index)=><li key={item.key} role="presentation">
        <button id={id+'-'+index} type="button" role="option"
          aria-selected={index===active}
          onPointerDown={event=>event.preventDefault()}
          onClick={()=>choose(item)}
          className={index===active?'ci-kelurahan-option-active':''}>
          <MapPin aria-hidden="true" size={17}/><span>{item.label}</span>
        </button>
      </li>)}
    </ul>}

  </div>;
}
