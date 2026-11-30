/** Recovery callback detection without ever reading or logging token values. */
export type RecoveryUrl = { search: string; hash: string };
export function hasRecoveryCallback(url: RecoveryUrl): boolean {
  const query = new URLSearchParams(url.search);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  return query.get('flow') === 'recovery'
    || query.get('type') === 'recovery'
    || hash.get('type') === 'recovery'
    || query.has('code') || query.has('token_hash');
}
export function hasRecoveryLinkError(url: RecoveryUrl): boolean {
  const query = new URLSearchParams(url.search);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  return query.has('error') || query.has('error_code') || hash.has('error') || hash.has('error_code');
}
export function validateRecoveryPassword(password: string, confirmation: string): string | null {
  if (!password || !confirmation) return 'Lengkapi password baru dan konfirmasinya.';
  if (password.length < 8) return 'Password baru minimal 8 karakter.';
  if (password !== confirmation) return 'Konfirmasi password tidak sama.';
  return null;
}
