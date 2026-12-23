// Keep the signed provider's exact link/code, including all redirect parameters.
export function checkedAuthUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    throw new Error("Invalid provider confirmation URL");
  }
  return url;
}
export function checkedAuthCode(token: string): string {
  if (!/^\d{6,10}$/.test(token)) throw new Error("Invalid provider verification code");
  return token;
}
