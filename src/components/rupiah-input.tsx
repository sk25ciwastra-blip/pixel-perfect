import { formatMoneyInput, normalizeMoneyInput } from '@/lib/money-format';
import type { InputHTMLAttributes } from 'react';

type MoneyInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'inputMode'> & {
  value: string | number;
  onChange?: ((rawRupiah: string) => void) | undefined;
};

/** Numeric strings are kept unformatted in React state and database requests. */
export function RupiahInput({ value, onChange, ...props }: MoneyInputProps) {
  return <input {...props} type="text" inputMode="numeric" autoComplete="off"
    value={formatMoneyInput(value)}
    onChange={event => onChange?.(normalizeMoneyInput(event.target.value))} />;
}
