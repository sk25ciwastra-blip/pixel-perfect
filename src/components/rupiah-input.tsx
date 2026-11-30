import type { InputHTMLAttributes } from 'react';

type MoneyInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'inputMode'> & {
  value: string | number;
  onChange?: (rawRupiah: string) => void;
};

/** Numeric strings are kept unformatted in React state and database requests. */
export function normalizeMoneyInput(value: string): string {
  const sign = value.trimStart().startsWith('-') ? '-' : '';
  const digits = value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits ? sign + digits : '';
}

export function formatMoneyInput(value: string | number): string {
  const raw = String(value ?? '');
  const negative = raw.trimStart().startsWith('-');
  const digits = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (!digits) return '';
  return (negative ? '-' : '') + digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function RupiahInput({ value, onChange, ...props }: MoneyInputProps) {
  return <input {...props} type="text" inputMode="numeric" autoComplete="off"
    value={formatMoneyInput(value)}
    onChange={event => onChange?.(normalizeMoneyInput(event.target.value))} />;
}
