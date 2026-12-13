/** Retry only explicitly transient provider responses before acceptance.
 * Provider handles delivery retries after acceptance. Never retry a suppression,
 * permanent error, or unknown failure. Reuse exactly the same send payload/key.
 */
export async function retryEmailAcceptance<T>(
  send: () => Promise<T>,
  isTransient: (error: unknown) => boolean,
  wait: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms)),
): Promise<T> {
  try { return await send(); }
  catch (error) {
    if (!isTransient(error)) throw error;
    await wait(500);
    return send();
  }
}
export function isTransientEmailStatus(status: unknown): boolean {
  return status === 502 || status === 503 || status === 504;
}
