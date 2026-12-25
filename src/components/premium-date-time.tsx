import { useId, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { DayPicker } from 'react-day-picker';
import { id as localeId } from 'react-day-picker/locale';
import { CalendarDays, Clock } from 'lucide-react';
import 'react-day-picker/style.css';
import '@/components/premium-date-time.css';

type Kind = 'date' | 'time' | 'datetime-local';
type Props = {
  type: Kind; value: string; onChange: (event: {target:{value:string}})=>void;
  required?: boolean; disabled?: boolean; readOnly?: boolean; min?: string; max?: string;
  step?: number | string; className?: string; 'aria-label': string;
};
const pad = (n: number) => String(n).padStart(2,'0');
function localDate(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const y = Number(match[1]), m = Number(match[2]), d = Number(match[3]);
  const result = new Date(2000,0,1,12);
  result.setFullYear(y,m-1,d);
  return result.getFullYear()===y && result.getMonth()===m-1 && result.getDate()===d ? result : undefined;
}
function dateString(date: Date): string {
  return String(date.getFullYear()).padStart(4,'0')+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate());
}
function wibToday(): Date {
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const get = (name: string) => parts.find(part=>part.type===name)?.value ?? '';
  return localDate(get('year')+'-'+get('month')+'-'+get('day')) ?? new Date();
}
function displayValue(value: string, type: Kind): string {
  if (!value) return type==='date'?'Pilih tanggal':type==='time'?'Pilih jam':'Pilih tanggal & jam';
  if (type==='time') return value+' WIB';
  const date = localDate(value.slice(0,10));
  const label = date ? new Intl.DateTimeFormat('id-ID',{day:'2-digit',month:'short',year:'numeric'}).format(date) : value;
  return type==='datetime-local' ? label+' · '+value.slice(11)+' WIB' : label;
}
function validDraft(value:string,type:Kind,min?:string,max?:string,step?:string|number):boolean {
  // Use the same HTML constraints as the original field, without displaying a native picker.
  const probe = document.createElement('input');
  probe.type=type; probe.required=true;
  if(min!==undefined)probe.min=min;
  if(max!==undefined)probe.max=max;
  if(step!==undefined)probe.step=String(step);
  probe.value=value;
  return Boolean(probe.value) && probe.validity.valid;
}
export function PremiumDateTime({type,value,onChange,required,disabled,readOnly,min,max,step,className,'aria-label':label}:Props){
  const id=useId();
  const minuteRef=useRef<HTMLInputElement>(null);
  const [open,setOpen]=useState(false);
  const [draftDate,setDraftDate]=useState('');
  const [hour,setHour]=useState('');
  const [minute,setMinute]=useState('');
  const [month,setMonth]=useState(()=>wibToday());
  const [yearText,setYearText]=useState('');
  const [error,setError]=useState('');
  const hasDate=type!=='time',hasTime=type!=='date';
  const minDate=hasDate&&min?localDate(min.slice(0,10)):undefined;
  const maxDate=hasDate&&max?localDate(max.slice(0,10)):undefined;
  const locked=Boolean(disabled||readOnly);
  function changeOpen(next:boolean){
    if(!next){setOpen(false);return;}
    if(locked)return;
    const date=hasDate?value.slice(0,10):'';
    const time=type==='time'?value:type==='datetime-local'?value.slice(11):'';
    const today=wibToday();
    const initialMonth=localDate(date)??(maxDate&&today>maxDate?maxDate:minDate&&today<minDate?minDate:today);
    setDraftDate(date);setHour(time.slice(0,2)||'00');setMinute(time.slice(3,5)||'00');
    setMonth(initialMonth);setYearText(String(initialMonth.getFullYear()));
    setError('');setOpen(true);
  }
  function navigate(next:Date){setMonth(next);setYearText(String(next.getFullYear()));}
  function jumpYear(raw:string){
    setYearText(raw.replace(/\D/g,'').slice(0,4));
    if(!/^\d{4}$/.test(raw))return;
    const year=Number(raw);
    if(year<1||year>9999)return;
    if((minDate&&year<minDate.getFullYear())||(maxDate&&year>maxDate.getFullYear()))return;
    const next=new Date(month);next.setDate(1);next.setFullYear(year);
    navigate(minDate&&next<minDate?minDate:maxDate&&next>maxDate?maxDate:next);
  }
  function apply(){
    if(locked)return;
    const validTime=/^\d{1,2}$/.test(hour)&&/^\d{1,2}$/.test(minute)&&Number(hour)<24&&Number(minute)<60;
    if(hasTime&&!validTime){setError('Jam harus 00–23 dan menit 00–59.');return;}
    const time=pad(Number(hour))+':'+pad(Number(minute));
    const next=type==='date'?draftDate:type==='time'?time:draftDate+'T'+time;
    if(!validDraft(next,type,min,max,step)){setError('Pilih tanggal atau jam yang valid dalam batas yang diizinkan.');return;}
    onChange({target:{value:next}});setOpen(false);
  }
  return <Popover.Root open={open&&!locked} onOpenChange={changeOpen}>
    <Popover.Trigger id={id} type="button" aria-label={label} aria-required={required??false} disabled={locked}
      className={['b25-date-trigger',className].filter(Boolean).join(' ')} data-empty={!value}>
      <span>{displayValue(value,type)}</span>
      {type==='time'?<Clock aria-hidden="true" size={17}/>:<CalendarDays aria-hidden="true" size={17}/>}
    </Popover.Trigger>
    <input type={type} value={value} min={min} max={max} step={step} required={required??false}
      disabled={disabled??false} readOnly={readOnly??false} tabIndex={-1} hidden aria-hidden="true"
      style={{display:'none'}} data-b25-date-proxy={id} onChange={event=>onChange({target:{value:event.target.value}})}/>
    <Popover.Portal>
      <Popover.Content className="b25-date-panel" align="center" sideOffset={6} collisionPadding={8}
        aria-label={label} onEscapeKeyDown={()=>setError('')}>
        <div className="b25-date-heading">{label}{hasTime?' · WIB':''}</div>
        {hasDate&&<>
          <label className="b25-date-year">Lompat ke tahun
            <input aria-label="Tahun kalender" inputMode="numeric" value={yearText} maxLength={4}
              onChange={event=>jumpYear(event.target.value)}/>
          </label>
          <DayPicker mode="single" locale={localeId} month={month} onMonthChange={navigate}
            selected={localDate(draftDate)} onSelect={day=>{if(day){setDraftDate(dateString(day));setError('');}}}
            disabled={[...(minDate?[{before:minDate}]:[]),...(maxDate?[{after:maxDate}]:[])]}
            {...(minDate?{startMonth:minDate}:{})} {...(maxDate?{endMonth:maxDate}:{})}
            today={wibToday()} weekStartsOn={1} showOutsideDays={false} fixedWeeks
            className="b25-date-calendar"/>
          <div className="b25-date-preview">{draftDate?displayValue(draftDate,'date'):'Belum ada tanggal dipilih'}</div>
        </>}
        {hasTime&&<div className="b25-time-fields">
          <label>JAM<input aria-label="Jam" inputMode="numeric" maxLength={2} value={hour} onFocus={event=>event.currentTarget.select()}
            onChange={event=>{const next=event.target.value.replace(/\D/g,'').slice(0,2);setHour(next);setError('');if(next.length===2&&Number(next)<24){minuteRef.current?.focus();minuteRef.current?.select();}}}/></label>
          <span>:</span>
          <label>MENIT<input ref={minuteRef} aria-label="Menit" inputMode="numeric" maxLength={2} value={minute}
            onChange={event=>{setMinute(event.target.value.replace(/\D/g,'').slice(0,2));setError('');}}/></label>
        </div>}
        {error&&<p className="b25-date-error" role="alert">{error}</p>}
        <div className="b25-date-actions">
          {!required&&value&&<button type="button" className="b25-date-clear" onClick={()=>{if(!locked){onChange({target:{value:''}});setOpen(false);}}}>Kosongkan</button>}
          <button type="button" onClick={()=>setOpen(false)}>Batal</button>
          <button type="button" className="b25-date-apply" onClick={apply}>Terapkan</button>
        </div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
