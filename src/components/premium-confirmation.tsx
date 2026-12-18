import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { ShieldAlert, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';

type RequestOptions = {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  reasonRequired?: boolean;
  alternativeLabel?: string;
};
type Ask = (options: RequestOptions, signal: AbortSignal) => Promise<string | null>;
type Pending = {
  options: RequestOptions;
  resolve: (value: string | null) => void;
  signal: AbortSignal;
  abort: () => void;
  trigger: HTMLElement | null;
};
const ConfirmationContext = createContext<Ask | null>(null);

// A single confirmation at a time. Cancellation and unmount always fail closed.
export function PremiumConfirmationProvider({ children }: { children: ReactNode }) {
  const pending = useRef<Pending | null>(null);
  const [request, setRequest] = useState<Pending | null>(null);
  const [reason, setReason] = useState('');
  const finish = useCallback((value: string | null) => {
    const current = pending.current;
    if (!current) return;
    pending.current = null;
    current.signal.removeEventListener('abort', current.abort);
    setRequest(null);
    current.resolve(value);
  }, []);
  useEffect(() => () => {
    const current = pending.current;
    pending.current = null;
    if (current) {
      current.signal.removeEventListener('abort', current.abort);
      current.resolve(null);
    }
  }, []);
  const ask = useCallback<Ask>((options, signal) => {
    if (signal.aborted || pending.current) return Promise.resolve(null);
    return new Promise(resolve => {
      const current: Pending = {
        options, resolve, signal,
        abort: () => { if (pending.current === current) finish(null); },
        trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null,
      };
      pending.current = current;
      signal.addEventListener('abort', current.abort, { once: true });
      setReason('');
      setRequest(current);
    });
  }, [finish]);
  const options = request?.options;
  return <ConfirmationContext.Provider value={ask}>
    {children}
    <AlertDialog.Root open={Boolean(request)} onOpenChange={open => { if (!open) finish(null); }}>
      {request && options && <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm" />
        <AlertDialog.Content
          className="fixed left-1/2 top-1/2 z-[201] grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-2xl border border-[#d5bd91] bg-[#fff9ef] p-5 text-[#30291f] shadow-[0_24px_70px_rgba(0,0,0,.5)] sm:p-6"
          onCloseAutoFocus={event => {
            if (request.trigger?.isConnected) {
              event.preventDefault();
              request.trigger.focus();
            }
          }}>
          <header className="grid justify-items-center gap-2 text-center">
            <p className="text-xs font-bold tracking-wider text-[#946b24]">BTRD25 MANAGEMENT</p>
            <span className="grid size-14 place-items-center rounded-full border border-[#dfc293] bg-[#f8e8cb] text-[#a87520]">
              {options.reasonRequired ? <ShieldAlert className="size-7" aria-hidden="true" /> : <TriangleAlert className="size-7" aria-hidden="true" />}
            </span>
            <AlertDialog.Title className="text-xl font-bold text-[#14294a]">{options.title}</AlertDialog.Title>
            <AlertDialog.Description className="whitespace-pre-line break-words text-sm leading-relaxed text-[#594f42]">{options.description}</AlertDialog.Description>
          </header>
          {options.reasonRequired && <label className="grid gap-2 text-sm font-semibold">
            Alasan Override (wajib)
            <textarea value={reason} onChange={event => setReason(event.target.value)} rows={3}
              className="w-full rounded-xl border border-[#cdbb9a] bg-white px-3 py-2 text-base font-normal outline-none focus:ring-2 focus:ring-[#b68b3e]"
              placeholder="Masukkan alasan untuk keperluan audit…" />
          </label>}
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 border-t border-[#dfcdae] pt-4">
            {options.alternativeLabel && !options.reasonRequired && <AlertDialog.Action asChild><Button type="button" variant="outline" className="col-span-2 h-auto min-h-11 whitespace-normal border-[#cdbb9a] bg-transparent px-2 text-[#30291f]" onClick={() => finish('alternative')}>{options.alternativeLabel}</Button></AlertDialog.Action>}
            <AlertDialog.Cancel asChild><Button type="button" variant="outline" className="h-auto min-h-11 whitespace-normal border-[#cdbb9a] bg-transparent px-2 text-[#30291f]">{options.cancelLabel ?? 'Batal'}</Button></AlertDialog.Cancel>
            <AlertDialog.Action asChild><Button type="button" disabled={options.reasonRequired && !reason.trim()}
              className={options.danger ? 'h-auto min-h-11 whitespace-normal border-0 bg-[#a73535] px-2 text-white hover:bg-[#8d2929]' : 'h-auto min-h-11 whitespace-normal px-2 text-[#30291f]'}
              onClick={event => {
                if (options.reasonRequired && !reason.trim()) { event.preventDefault(); return; }
                finish(options.reasonRequired ? reason.trim() : '');
              }}>{options.confirmLabel ?? 'Konfirmasi'}</Button></AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>}
    </AlertDialog.Root>
  </ConfirmationContext.Provider>;
}

// A route or form that unmounts cannot authorize a delayed write.
export function usePremiumConfirmation() {
  const ask = useContext(ConfirmationContext);
  const lifetime = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => { controller.abort(); lifetime.current = null; };
  }, []);
  return useCallback(async (options: RequestOptions): Promise<string | null> => {
    const signal = lifetime.current?.signal;
    if (!ask || !signal || signal.aborted) return null;
    const result = await ask(options, signal);
    return signal.aborted ? null : result;
  }, [ask]);
}
