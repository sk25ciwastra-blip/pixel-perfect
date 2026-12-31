import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { rpc } from '@/lib/data-live';
import { executePr574Activation } from '@/lib/finance-pr574-activation';

// Maintenance-only, accessible through the explicit link; normal UI is unchanged.
// The database independently verifies Owner, training, date, evidence and idempotency.
export function FinancePr574Activation({ onActivated }: { onActivated: () => Promise<unknown> }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [complete, setComplete] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    setVisible(window.location.hash === '#aktivasi-pr574');
  }, []);
  if (!visible) return null;

  async function activate() {
    if (inFlight.current || complete) return;
    inFlight.current = true;
    setBusy(true);
    setResult('');
    try {
      await executePr574Activation(rpc);
      setComplete(true);
      setResult('Kedua aktivasi berhasil. Jangan mulai transaksi sebelum Londo memverifikasi database LIVE.');
      try { await onActivated(); } catch { /* Independent LIVE verification is required. */ }
    } catch (error) {
      setResult(error instanceof Error ? error.message : 'Aktivasi belum terverifikasi.');
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return (
    <section className="panel-mewah mx-auto mb-4 max-w-2xl p-5" aria-label="Aktivasi PR 574">
      <h2 className="font-serif text-lg font-bold">Aktivasi Keuangan PR #574</h2>
      <p className="mt-2 text-sm">Jadwal 10% pada 31 Desember–1 Januari, 8% mulai 2 Januari. Koreksi setoran 30 Desember menjadi Rp637.000. Hanya lanjut saat operasional dihentikan.</p>
      <Button className="mt-4 w-full" disabled={busy || complete} onClick={() => void activate()}>
        {busy ? 'Memproses aktivasi…' : complete ? 'Aktivasi berhasil' : 'Aktifkan jadwal dan koreksi Closing'}
      </Button>
      {result && <p className="mt-3 text-sm" role="status">{result}</p>}
    </section>
  );
}
