import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function Pos58OwnerConfirmation() {
  const [requestId, setRequestId] = useState('');
  const [eventId, setEventId] = useState('');
  const [observed, setObserved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);
  const inFlight = useRef(false);
  const confirmations = useRef(new Map<string, string>());
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const valid = uuid.test(requestId.trim()) && uuid.test(eventId.trim());

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || !observed || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setStatus(null);
    const printRequestId = requestId.trim().toLowerCase();
    const spoolEventId = eventId.trim().toLowerCase();
    const key = `${printRequestId}:${spoolEventId}`;
    try {
      const confirmationId = confirmations.current.get(key) ?? crypto.randomUUID();
      confirmations.current.set(key, confirmationId);
      const { confirmPos58Physical } = await import('@/lib/pos58-official.functions');
      await confirmPos58Physical({ data: { printRequestId, spoolEventId, confirmationId } });
      setObserved(false);
      setStatus({ text: 'Hasil fisik tercatat dalam audit struk.', error: false });
    } catch {
      setStatus({ text: 'Konfirmasi belum dapat diverifikasi. Periksa bukti spooler dan gunakan ID yang sama.', error: true });
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return (
    <form className="space-y-3" onSubmit={confirm}>
      <label className="block text-sm">ID permintaan cetak
        <Input value={requestId} disabled={busy} onChange={event => { setRequestId(event.target.value); setObserved(false); }} />
      </label>
      <label className="block text-sm">ID bukti spooler
        <Input value={eventId} disabled={busy} onChange={event => { setEventId(event.target.value); setObserved(false); }} />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={observed} disabled={busy} onChange={event => setObserved(event.target.checked)} />
        Saya telah memeriksa struk fisik untuk permintaan ini.
      </label>
      <Button type="submit" disabled={!valid || !observed || busy}>Konfirmasi hasil fisik</Button>
      {status && <p role={status.error ? 'alert' : 'status'} className="text-sm">{status.text}</p>}
    </form>
  );
}
