import { describe, test, expect } from 'bun:test';
import { createClient } from '@supabase/supabase-js';
import { deferredRefresh, boundedRead, readPresentation } from '../src/lib/read-lifecycle';
const tick = () => new Promise(resolve => setTimeout(resolve, 10));
describe('auth callback and shared read regressions (no network)', () => {
  test('installed lockless auth client completes inline reads; deferred reads also complete', async () => {
    async function scenario(defer: boolean) {
      const client = createClient('http://localhost:1', 'synthetic-test-key', { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const auth = client.auth as any;
      await auth.initializePromise;
      auth._getUser = async () => ({ data: { user: { id: 'synthetic' } }, error: null });
      let completed = false;
      const queue = deferredRefresh(async () => { await auth.getUser(); completed = true; }, () => {});
      const { data } = auth.onAuthStateChange((event: string) => {
        if (event === 'SIGNED_IN') {
          if (defer) queue.schedule(); else void auth.getUser().then(() => { completed = true; });
        }
      });
      await auth._notifyAllSubscribers('SIGNED_IN', null, false);
      await tick(); await tick();
      queue.dispose(); data.subscription.unsubscribe();
      return completed;
    }
    expect(await scenario(false)).toBe(true);
    expect(await scenario(true)).toBe(true);
  });
  test('callback returns before work; superseded and disposed refresh cannot commit', async () => {
    let callback = true; let commits = 0; let finish: (() => void) | undefined;
    const queue = deferredRefresh(async current => {
      expect(callback).toBe(false);
      await new Promise<void>(resolve => { finish = resolve; });
      if (current()) commits++;
    }, () => {});
    queue.schedule(); callback = false; expect(commits).toBe(0);
    await tick(); queue.schedule(); finish?.(); await tick();
    queue.dispose(); finish?.(); await tick(); expect(commits).toBe(0);
  });
  test('rejected read exits loading as error; actual empty is ready', async () => {
    const rejected = await boundedRead(async () => { throw new Error('Denied'); });
    expect(readPresentation([{ loading: false, error: rejected.error!.message }])).toBe('error');
    expect(readPresentation([{ loading: true, error: '' }])).toBe('loading');
    const empty = await boundedRead(async () => ({ data: [], error: null }));
    expect(empty.data).toEqual([]); expect(readPresentation([{ loading: false, error: '' }])).toBe('ready');
  });
  test('timeout bounded to two attempts; permission errors never retried', async () => {
    let calls = 0;
    const result = await boundedRead(() => { calls++; return new Promise(() => {}); }, 5);
    expect(calls).toBe(2); expect(result.error?.message).toContain('Waktu pemuatan');
    calls = 0;
    const denied = await boundedRead(async () => { calls++; return { data: null, error: { message: 'permission denied', code: '42501' } }; });
    expect(calls).toBe(1); expect(denied.error?.message).toBe('permission denied');
  });
});

// Execute the actual hook with deterministic React and Data API substitutes.
// No auth session, real rows, network, or writes are involved.
import ts from 'typescript';
import { readFileSync } from 'node:fs';
function tableHarness(request: () => Promise<unknown>, realClient?: ReturnType<typeof createClient>) {
  const source = readFileSync('src/lib/data-live.ts', 'utf8');
  const ast = ts.createSourceFile('data-live.ts', source, ts.ScriptTarget.Latest, true);
  const hook = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'useTable')!;
  const compiled = ts.transpileModule(hook.getText(ast).replace('export ', ''), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const state: any[] = []; const effects: (() => void)[] = []; let slot = 0;
  const query: any = { then: (resolve: any, reject: any) => request().then(resolve, reject) };
  for (const method of ['select', 'order', 'eq', 'is', 'range', 'abortSignal']) query[method] = () => query;
  const run = new Function('useState','useRef','useCallback','useEffect','useId','supabase','boundedRead','bacaTransaksiOperasional', compiled + '\nreturn useTable;')(
    (initial: any) => { const id = slot++; state[id] = initial; return [initial, (v: any) => { state[id] = v; }]; },
    (value: any) => ({ current: value }), (fn: any) => fn, (fn: any) => effects.push(fn), () => 'test',
    realClient ? new Proxy(realClient, { get(target, prop, receiver) {
      if (prop === 'channel') return () => ({ on: () => ({ subscribe: () => ({}) }) });
      if (prop === 'removeChannel') return async () => {};
      return Reflect.get(target, prop, receiver);
    } }) : { from: () => query, channel: () => ({ on: () => ({ subscribe: () => ({}) }) }), removeChannel: async () => {} },
    boundedRead, () => { throw new Error('unused'); });
  const result = run('rooms');
  const cleanups = effects.map(effect => effect());
  return { result, state, cleanup: () => cleanups.forEach(cleanup => { if (typeof cleanup === 'function') cleanup(); }) };
}
test('actual useTable catches rejection and exits loading without claiming empty success', async () => {
  const h = tableHarness(async () => { throw new Error('permission denied'); });
  await h.result.refresh();
  expect(h.state[1]).toBe('permission denied'); expect(h.state[2]).toBe(false); h.cleanup();
});
test('actual useTable accepts real empty; newer response wins; unmount discards late response', async () => {
  const pending: ((v: unknown) => void)[] = [];
  const h = tableHarness(() => new Promise(resolve => pending.push(resolve)));
  await Promise.resolve(); await Promise.resolve();
  const second = h.result.refresh(); await Promise.resolve(); await Promise.resolve();
  pending[1]!({ data: [], error: null }); await second;
  expect(h.state[0]).toEqual([]); expect(h.state[1]).toBe(''); expect(h.state[2]).toBe(false);
  pending[0]!({ data: [{ id: 'stale' }], error: null }); await tick(); expect(h.state[0]).toEqual([]);
  const last = h.result.refresh(); await Promise.resolve(); await Promise.resolve(); h.cleanup();
  pending[2]!({ data: [{ id: 'disposed' }], error: null }); await last; expect(h.state[0]).toEqual([]);
});
test('transport retry can recover, without retrying application rejection', async () => {
  let attempts = 0;
  const recovered = await boundedRead(async () => {
    if (++attempts === 1) throw new TypeError('Failed to fetch');
    return { data: ['recovered'], error: null };
  });
  expect(attempts).toBe(2); expect(recovered.data).toEqual(['recovered']);
});
test('actual useTable throwOnError remains available for operational callers', async () => {
  const h = tableHarness(async () => ({ data: null, error: { message: 'Denied', code: '42501' } }));
  await expect(h.result.refresh({ throwOnError: true })).rejects.toThrow('Denied');
  expect(h.state[1]).toBe('Denied'); expect(h.state[2]).toBe(false); h.cleanup();
});
test('actual PeranProvider listener schedules verified-user refresh outside callback', async () => {
  const source = readFileSync('src/lib/peran.tsx', 'utf8');
  const ast = ts.createSourceFile('peran.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let effect: ts.Node | undefined;
  function visit(n: ts.Node) {
    if (ts.isCallExpression(n) && n.expression.getText(ast) === 'useEffect') effect = n.arguments[0];
    ts.forEachChild(n, visit);
  }
  visit(ast); expect(effect).toBeDefined();
  const code = ts.transpileModule('const effect = ' + effect!.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let listener: ((event: string) => void) | undefined; let calls = 0; const states: any[] = [];
  const client = { auth: {
    getUser: async () => { calls++; return { data: { user: { id: 'synthetic-owner' } }, error: null }; },
    onAuthStateChange: (fn: any) => { listener = fn; return { data: { subscription: { unsubscribe() {} } } }; },
  }, from: (table: string) => {
    expect(table).toBe('user_roles');
    return { select: () => ({ eq: (_column: string, id: string) => {
      expect(id).toBe('synthetic-owner');
      return { maybeSingle: async () => ({ data: { role: 'owner' }, error: null }) };
    } }) };
  } };
  const browserWindow = { setInterval: () => 1, clearInterval: () => {}, addEventListener: () => {}, removeEventListener: () => {} };
  const browserDocument = { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} };
  const effectFn = new Function('supabase','deferredRefresh','setState','NO_TRAINING_CONTEXT','getTrainingContext','labelPosisi','window','document', code + '\nreturn effect;')(
    client, deferredRefresh, (state: any) => states.push(state), {}, () => { throw new Error('Owner must not use staff training'); }, {}, browserWindow, browserDocument);
  const cleanup = effectFn(); listener!('SIGNED_IN'); expect(calls).toBe(0);
  await tick(); expect(calls).toBe(1); expect(states[0]?.posisiKode).toBe('owner'); expect(states[0]?.masuk).toBe(true);
  listener!('SIGNED_OUT'); cleanup(); await tick(); expect(calls).toBe(1);
});

test('actual installed SDK rejects a detached from method; shared hook reads real nonempty REST response via client receiver', async () => {
  const rows = [{ id: 'synthetic-room', active: true, status: 'occupied' }];
  let requests = 0;
  const client = createClient('http://localhost:1', 'synthetic-test-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (input) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      expect(url.pathname).toBe('/rest/v1/rooms');
      requests++;
      return new Response(JSON.stringify(rows), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } },
  });
  const detached = client.from as (name: string) => unknown;
  expect(() => detached('rooms')).toThrow();
  const h = tableHarness(async () => { throw new Error('unused mock'); }, client);
  await h.result.refresh();
  expect(requests).toBeGreaterThan(0);
  expect(h.state[0]).toEqual(rows);
  expect(h.state[1]).toBe('');
  expect(h.state[2]).toBe(false);
  h.cleanup();
});
