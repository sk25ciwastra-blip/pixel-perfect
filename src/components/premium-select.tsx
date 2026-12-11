import { Children, isValidElement, useEffect, useId, useRef, useState, type ReactNode, type ReactElement } from 'react';
import * as Select from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import '@/components/premium-select.css';

type OptionProps = { value?: string | number; disabled?: boolean; hidden?: boolean; children?: ReactNode };
type Props = {
  value?: string | number;
  defaultValue?: string | number;
  name?: string;
  id?: string;
  onChange?: (event: { target: { value: string } }) => void;
  children: ReactNode;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  'aria-label': string;
  'data-placeholder'?: boolean;
};
// Encode every real option, including the selectable empty/reset option.
// The original HTML select remains a hidden constraint/form-data proxy.
const optionValue = (option: ReactElement<OptionProps>) => String(option.props.value ?? Children.toArray(option.props.children).map(child => typeof child === 'string' || typeof child === 'number' ? String(child) : '').join(''));
export function PremiumSelect({ value: controlled, defaultValue, name, id: explicitId, onChange, children, disabled, required, className, 'aria-label': label, 'data-placeholder': placeholder }: Props) {
  const generatedId = useId();
  const id = explicitId ?? generatedId;
  const proxy = useRef<HTMLSelectElement>(null);
  const options = Children.toArray(children).filter((child): child is ReactElement<OptionProps> =>
    isValidElement(child) && child.type === 'option');
  const first = options.find(option => !option.props.disabled);
  const initial = String(defaultValue ?? (first ? optionValue(first) : ''));
  const [uncontrolled, setUncontrolled] = useState(initial);
  const [fieldsetDisabled, setFieldsetDisabled] = useState(false);
  const [open, setOpen] = useState(false);
  const value = controlled === undefined ? uncontrolled : String(controlled);
  const selected = options.find(option => optionValue(option) === value);
  const blocked = Boolean(disabled || fieldsetDisabled);
  useEffect(() => {
    const field = proxy.current;
    if (!field) return;
    const form = field.form;
    const reset = (event: Event) => queueMicrotask(() => {
      if (!event.defaultPrevented && controlled === undefined) setUncontrolled(initial);
    });
    const syncDisabled = () => {
      const inherited = field.matches(':disabled') && !field.disabled;
      setFieldsetDisabled(inherited);
      if (inherited || field.disabled) setOpen(false);
    };
    syncDisabled();
    const observer = new MutationObserver(syncDisabled);
    for (let parent = field.parentElement; parent; parent = parent.parentElement) {
      if (parent.tagName === 'FIELDSET') observer.observe(parent, {attributes:true, attributeFilter:['disabled']});
    }
    observer.observe(field, {attributes:true, attributeFilter:['disabled']});
    form?.addEventListener('reset', reset);
    return () => { observer.disconnect(); form?.removeEventListener('reset', reset); };
  }, [controlled, initial, disabled]);
  function change(next: string) {
    if (blocked || proxy.current?.matches(':disabled')) return;
    if (controlled === undefined) setUncontrolled(next);
    onChange?.({ target: { value: next } });
  }
  const visible = options.filter(option => !option.props.hidden);
  const encoded = (v: string) => 'option:' + v;
  const current = selected && !selected.props.hidden ? encoded(value) : '';
  return <Select.Root value={current} disabled={blocked} open={open && !blocked}
    onOpenChange={next => { if (!next || !blocked) setOpen(next); }}
    onValueChange={next => {
      const option = visible.find(item => encoded(optionValue(item)) === next && !item.props.disabled);
      if (option) change(optionValue(option));
    }}>
    <Select.Trigger id={id} aria-label={label} aria-required={required ?? false}
      data-placeholder={placeholder ? 'true' : undefined}
      className={['b25-select-trigger', className].filter(Boolean).join(' ')}>
      <span className="b25-select-value">{selected?.props.children ?? 'Pilih pilihan'}</span>
      <Select.Icon asChild><ChevronDown aria-hidden="true" className="b25-select-chevron"/></Select.Icon>
    </Select.Trigger>
    <select ref={proxy} name={name} aria-hidden="true" tabIndex={-1} hidden style={{display:'none'}} data-b25-select-proxy={id}
      required={required ?? false} disabled={disabled ?? false} value={selected ? value : ''}
      onChange={event => change(event.target.value)}>
      {!options.some(option => optionValue(option) === '') && !selected && <option value="" disabled hidden>—</option>}
      {children}
    </select>
    <Select.Portal>
      <Select.Content position="popper" sideOffset={5} collisionPadding={10} className="b25-select-content">
        <Select.Viewport className="b25-select-viewport">
          {visible.map(option => <Select.Item key={encoded(optionValue(option))} value={encoded(optionValue(option))}
            disabled={option.props.disabled ?? false} className="b25-select-option">
            <Select.ItemText>{option.props.children}</Select.ItemText>
            <Select.ItemIndicator className="b25-select-indicator"><Check aria-hidden="true" size={18}/></Select.ItemIndicator>
          </Select.Item>)}
          {!visible.length && <div className="b25-select-empty">Belum ada pilihan tersedia.</div>}
        </Select.Viewport>
      </Select.Content>
    </Select.Portal>
  </Select.Root>;
}
