/** Auth callbacks must return before starting another client API call. */
export function deferredRefresh(work: (current: () => boolean) => Promise<void>, failed: (error: unknown) => void) {
  let generation = 0;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    schedule() {
      const id = ++generation;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const current = () => !disposed && id === generation;
        void work(current).catch(error => { if (current()) failed(error); });
      }, 0);
    },
    dispose() { disposed = true; generation++; clearTimeout(timer); },
  };
}

export function readPresentation(sources: { loading: boolean; error: string }[]) {
  if (sources.some(source => source.error)) return 'error';
  return sources.some(source => source.loading) ? 'loading' : 'ready';
}

type Failure = { message: string; code?: string; status?: number };
/** One retry for transport/timeout only; authorization failures remain visible. */
export async function boundedRead<T>(read: (signal: AbortSignal) => PromiseLike<{ data: T | null; error: Failure | null }>, timeoutMs = 15000) {
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        Promise.resolve().then(() => read(controller.signal)),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new Error('Waktu pemuatan habis. Silakan coba lagi.')); }, timeoutMs);
        }),
      ]);
      const failure = result.error;
      if (attempt === 0 && failure && !['42501', 'PGRST301', 'PGRST302'].includes(failure.code ?? '')
        && failure.status !== 401 && failure.status !== 403 && /fetch|network|timeout|timed out/i.test(failure.message)) continue;
      return result;
    } catch (error) {
      if (attempt === 0 && (controller.signal.aborted || error instanceof TypeError)) continue;
      return { data: null, error: { message: error instanceof Error ? error.message : 'Data belum dapat dimuat.' } };
    } finally { clearTimeout(timer); }
  }
}
