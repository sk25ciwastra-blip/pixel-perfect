import { useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { downloadPos58Demo } from '@/lib/pos58-demo.functions';

export function Pos58DemoDownload() {
  const download = useServerFn(downloadPos58Demo);
  const inFlight = useRef(false);
  const [terminalId, setTerminalId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function save() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    try {
      const result = await download({ data: { terminalId: terminalId.trim() } });
      const url = URL.createObjectURL(new Blob([result.contents], { type: 'application/octet-stream' }));
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = `baturaden-demo-${result.requestId}.pos58`;
        link.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setMessage('Buka paket unduhan dari Pendamping POS58 di Windows.');
    } catch {
      setMessage('Paket DEMO tidak dapat diunduh. Periksa ID terminal dan akses Owner.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <span className="inline-flex flex-wrap items-center gap-2">
    <input aria-label="ID terminal POS58" placeholder="ID terminal POS58"
      maxLength={44} value={terminalId} onChange={event => setTerminalId(event.target.value)}
      className="w-44 rounded border border-input bg-background px-2 py-1 text-sm" />
    <Button type="button" size="sm" variant="outline"
      disabled={busy || !/^[A-Za-z0-9+/]{43}=$/.test(terminalId.trim())} onClick={() => void save()}>
      Unduh DEMO POS58
    </Button>
    {message && <span role="status" className="text-xs">{message}</span>}
  </span>;
}
