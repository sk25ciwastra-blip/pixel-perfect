import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

type SpoolAudit = {
  print_request_id: string;
  spool_event_id: string;
  transaction_number: string;
  print_no: number;
  payment_method: string;
  payment_amount: number;
  job_id: number;
  terminal_id: string;
  observed_at: string;
  status: 'SPOOL_SUBMITTED';
};

function wib(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) + ' WIB'
    : 'Waktu tidak tersedia';
}

export function Pos58OwnerConfirmation() {
  const [items, setItems] = useState<SpoolAudit[]>([]);
  const [reviewed, setReviewed] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);
  const inFlight = useRef(false);
  // Retain the same idempotency key after an uncertain server response.
  const confirmations = useRef(new Map<string, string>());

  async function loadQueue() {
    setLoading(true);
    try {
      const { listPos58PendingOwnerConfirmation } = await import('@/lib/pos58-official.functions');
      const result = await listPos58PendingOwnerConfirmation({ data: { limit: 25 } });
      setItems(result.items);
      setReviewed({});
      setStatus(null);
    } catch {
      setItems([]);
      setStatus({ text: 'Daftar audit tidak dapat dibaca. Belum ada konfirmasi yang dapat dilakukan.', error: true });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadQueue(); }, []);

  async function confirm(item: SpoolAudit) {
    if (!reviewed[item.print_request_id] || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setStatus(null);
    const key = item.print_request_id + ':' + item.spool_event_id;
    const confirmationId = confirmations.current.get(key) ?? crypto.randomUUID();
    confirmations.current.set(key, confirmationId);
    try {
      const { confirmPos58Physical } = await import('@/lib/pos58-official.functions');
      await confirmPos58Physical({ data: {
        printRequestId: item.print_request_id,
        spoolEventId: item.spool_event_id,
        confirmationId,
      } });
      setItems(previous => previous.filter(entry => entry.print_request_id !== item.print_request_id));
      setReviewed(previous => ({ ...previous, [item.print_request_id]: false }));
      setStatus({ text: 'Konfirmasi fisik berhasil dicatat pada audit struk.', error: false });
    } catch {
      setStatus({ text: 'Status konfirmasi belum pasti. Periksa audit dan hasil fisik sebelum mencoba lagi; jangan cetak ulang.', error: true });
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return (
    <section className="space-y-3" aria-label="Daftar konfirmasi struk POS58">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm">Hanya bukti spooler yang diverifikasi server yang muncul di sini. Konfirmasi setelah melihat struk fisik.</p>
        <Button type="button" variant="outline" disabled={busy || loading} onClick={() => void loadQueue()}>
          Perbarui
        </Button>
      </div>
      {loading && <p role="status" className="text-sm">Memuat audit cetak...</p>}
      {!loading && items.length === 0 && !status?.error && (
        <p role="status" className="text-sm">Belum ada cetakan yang menunggu konfirmasi fisik.</p>
      )}
      {items.map(item => (
        <div key={item.print_request_id} className="rounded-xl border border-border bg-background p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{item.transaction_number} — {item.print_no > 1 ? `SALINAN ${item.print_no - 1}` : 'STRUK ASLI'}</p>
            <span className="text-xs text-muted-foreground">Job {item.job_id} · {item.status}</span>
          </div>
          <p className="text-sm">
            {item.payment_method} · Rp{item.payment_amount.toLocaleString('id-ID')} · {wib(item.observed_at)}
          </p>
          <p className="break-all text-xs text-muted-foreground">Terminal: {item.terminal_id}</p>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" disabled={busy}
              checked={Boolean(reviewed[item.print_request_id])}
              onChange={event => setReviewed(previous => ({
                ...previous, [item.print_request_id]: event.target.checked,
              }))} />
            Saya sudah memeriksa struk fisik untuk transaksi dan Job ID ini.
          </label>
          <Button type="button" disabled={busy || !reviewed[item.print_request_id]}
            onClick={() => void confirm(item)}>
            Konfirmasi hasil fisik
          </Button>
        </div>
      ))}
      {status && <p role={status.error ? 'alert' : 'status'} className="text-sm">{status.text}</p>}
    </section>
  );
}
