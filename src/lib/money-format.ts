/** Format an integer Rupiah value for editing. The server still receives raw digits. */
export function normalizeMoneyInput(value: string): string {
  const negative = value.trimStart().startsWith('-');
  const digits = value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits ? (negative ? '-' : '') + digits : '';
}

export function formatMoneyInput(value: string | number): string {
  const raw = normalizeMoneyInput(String(value ?? ''));
  const negative = raw.startsWith('-');
  const digits = raw.replace(/\D/g, '');
  return digits ? (negative ? '-' : '') + digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '';
}
