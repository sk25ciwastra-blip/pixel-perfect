import { Children, isValidElement, useId, type ReactNode, type ReactElement } from 'react';
import * as Select from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import '@/components/premium-select.css';

type OptionProps = { value: string; disabled?: boolean; hidden?: boolean; children?: ReactNode };
type Props = {
  value: string;
  onChange: (event: { target: { value: string } }) => void;
  children: ReactNode;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  'aria-label': string;
  'data-placeholder'?: boolean;
};
// Encode every real option, including the selectable empty/reset option.
// The original HTML select remains a hidden constraint/form-data proxy.
export function PremiumSelect({ value, onChange, children, disabled, required, className, 'aria-label': label, 'data-placeholder': placeholder }: Props) {
  const id = useId();
  const options = Children.toArray(children).filter((child): child is ReactElement<OptionProps> =>
    isValidElement(child) && child.type === 'option');
  const selected = options.find(option => option.props.value === value);
  const visible = options.filter(option => !option.props.hidden);
  const encoded = (v: string) => 'option:' + v;
  const current = selected && !selected.props.hidden ? encoded(value) : '';
  return <Select.Root value={current} disabled={disabled ?? false}
    onValueChange={next => {
      const option = visible.find(item => encoded(item.props.value) === next && !item.props.disabled);
      if (option) onChange({ target: { value: option.props.value } });
    }}>
    <Select.Trigger id={id} aria-label={label} aria-required={required ?? false}
      data-placeholder={placeholder ? 'true' : undefined}
      className={['b25-select-trigger', className].filter(Boolean).join(' ')}>
      <span className="b25-select-value">{selected?.props.children ?? 'Pilih pilihan'}</span>
      <Select.Icon asChild><ChevronDown aria-hidden="true" className="b25-select-chevron"/></Select.Icon>
    </Select.Trigger>
    <select aria-hidden="true" tabIndex={-1} hidden style={{display:'none'}} data-b25-select-proxy={id}
      required={required ?? false} disabled={disabled ?? false} value={value}
      onChange={event => onChange({target:{value:event.target.value}})}>
      {children}
    </select>
    <Select.Portal>
      <Select.Content position="popper" sideOffset={5} collisionPadding={10} className="b25-select-content">
        <Select.Viewport className="b25-select-viewport">
          {visible.map(option => <Select.Item key={encoded(option.props.value)} value={encoded(option.props.value)}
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
