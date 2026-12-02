import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { rupiah } from '@/lib/data-contoh';
import { nilaiSetoran, setoranEfektif } from '@/lib/setoran-efektif';
import type { Database } from '@/integrations/supabase/types';

type Deposit = Database['public']['Tables']['finance_deposits']['Row'];
type CashSession = Database['public']['Tables']['finance_cash_sessions']['Row'];
type Employee = Database['public']['Tables']['employees']['Row'];

const wib = (date?: string | null) => date
  ? new Date(date).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) + ' WIB'
  : '—';
const labels: Record<string, string> = {
  MENUNGGU_KONFIRMASI_OWNER: 'MENUNGGU OWNER',
  DITERIMA: 'DITERIMA OWNER',
  DITOLAK: 'DITOLAK',
  BELUM_DITERIMA: 'BELUM DITERIMA',
};
export function RiwayatSetoranKeuangan({ deposits, sessions, employees, loading, error, refresh, isOwner }: {
  deposits: Deposit[]; sessions: CashSession[]; employees: Employee[];
  loading: boolean; error: string; refresh: () => Promise<unknown>; isOwner: boolean;
}) {
  const [filter, setFilter] = useState('SEMUA');
  const [selected, setSelected] = useState<Deposit | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const bySession = useMemo(() => new Map(sessions.map(x => [x.id, x])), [sessions]);
  const byUser = useMemo(() => new Map(employees.map(x => [x.user_id, x.name])), [employees]);
  // No rejected attempts in operating totals or the default ledger.
  // The original finance_deposits rows are never changed or deleted.
  const sorted = useMemo(() => setoranEfektif(deposits), [deposits]);
  const visible = sorted.filter(d => {
    const session = bySession.get(d.session_id);
    const match = [d.id, d.method, d.proof_ref, session?.operational_date ?? '', byUser.get(d.submitted_by) ?? ''].join(' ').toLowerCase();
    return (filter === 'SEMUA' || d.status === filter) && match.includes(search.trim().toLowerCase());
  });
  const pageRows = visible.slice(page * 15, (page + 1) * 15);
  const approved = sorted.filter(x => x.status === 'DITERIMA');
  const pending = sorted.filter(x => x.status === 'MENUNGGU_KONFIRMASI_OWNER');
  return <section data-panel="riwayat-setoran" className="kf-panel mt-5">
    <div className="kf-panel-head"><div className="kf-panel-heading"><div>
      <h2 className="font-serif">Riwayat Setoran Cash & Transfer</h2>
      <p className="text-muted-foreground">Setoran diterima dan pengajuan yang masih menunggu, lintas sesi termasuk FINAL. Pengajuan yang ditolak tidak dihitung.</p>
    </div></div></div>
    {error ? <p role="alert" className="mb-4 rounded-lg border border-red-500/40 p-3 text-sm">Riwayat Setoran tidak dapat dimuat: {error}. Total tidak ditampilkan agar tidak menyesatkan.</p>
    : loading ? <p role="status">Memuat riwayat Setoran…</p>
    : <>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        {[
          ['Diterima Owner', nilaiSetoran(approved), approved.length],
          ['Menunggu keputusan', nilaiSetoran(pending), pending.length],
        ].map(([label, amount, count]) => <div key={String(label)} className="rounded-lg border border-gold/20 bg-secondary p-4">
          <p className="text-xs text-muted-foreground">{label}</p>
          <strong className="mt-1 block text-lg tabular-nums">{rupiah(Number(amount))}</strong>
          <p className="text-xs text-muted-foreground">{count} setoran</p>
        </div>)}
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <select aria-label="Filter status Setoran" className="rounded-md border border-gold/20 bg-background px-3 py-2 text-sm" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}>
          <option value="SEMUA">Semua status</option>
          {(['DITERIMA', 'MENUNGGU_KONFIRMASI_OWNER'] as const).map(status => <option key={status} value={status}>{labels[status]}</option>)}
        </select>
        <input aria-label="Cari Setoran" className="min-w-0 flex-1 rounded-md border border-gold/20 bg-background px-3 py-2 text-sm" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}} placeholder="Cari sesi, operator, metode, atau referensi" />
        <Button variant="outline" onClick={()=>void refresh()}>Muat ulang</Button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-gold/20">
        <table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-gold/10 text-xs"><tr>
          <th className="p-3">Pengajuan WIB</th><th className="p-3">Sesi</th><th className="p-3">Petugas</th>
          <th className="p-3">Metode</th><th className="p-3 text-right">Nominal</th><th className="p-3">Status</th><th className="p-3">Keputusan WIB</th><th className="p-3">Detail</th>
        </tr></thead><tbody>
          {pageRows.map(d=><tr key={d.id} className="border-t border-gold/10">
            <td className="p-3 whitespace-nowrap">{wib(d.created_at)}</td>
            <td className="p-3">{bySession.get(d.session_id)?.operational_date ?? d.session_id.slice(0,8)} {bySession.get(d.session_id)?.status === 'FINAL' ? '· FINAL' : ''}</td>
            <td className="p-3">{byUser.get(d.submitted_by) ?? d.submitted_by.slice(0,8)}</td>
            <td className="p-3">{d.method}</td>
            <td className="p-3 text-right tabular-nums font-semibold">{rupiah(Number(d.amount))}</td>
            <td className="p-3">{labels[d.status] ?? d.status}</td>
            <td className="p-3 whitespace-nowrap">{wib(d.confirmed_at)}</td>
            <td className="p-3"><Button size="sm" variant="outline" onClick={()=>setSelected(d)}>Lihat</Button></td>
          </tr>)}
          {!pageRows.length && <tr><td colSpan={8} className="p-5 text-center text-muted-foreground">Tidak ada Setoran untuk filter ini.</td></tr>}
        </tbody></table>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-sm">
        <span>{visible.length} setoran ditampilkan · Halaman {page+1}</span>
        <div className="flex gap-2"><Button size="sm" variant="outline" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Sebelumnya</Button>
          <Button size="sm" variant="outline" disabled={(page+1)*15>=visible.length} onClick={()=>setPage(p=>p+1)}>Berikutnya</Button></div>
      </div>
    </>}
    {selected && <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 p-4">
      <section role="dialog" aria-modal="true" aria-label="Detail Riwayat Setoran" className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-xl border border-gold/40 bg-background p-5 shadow-2xl">
        <h3 className="mb-3 font-serif text-xl">Detail Riwayat Setoran</h3>
        {[
          ['Nominal',rupiah(Number(selected.amount))],['Status',labels[selected.status] ?? selected.status],
          ['Sesi',bySession.get(selected.session_id)?.operational_date ?? selected.session_id],
          ['Petugas',byUser.get(selected.submitted_by) ?? selected.submitted_by],
          ['Diajukan',wib(selected.created_at)],['Diputuskan',wib(selected.confirmed_at)],
          ['Dikonfirmasi oleh',byUser.get(selected.confirmed_by ?? '') ?? (selected.confirmed_by || '—')],
          ['Metode',selected.method],['Referensi',selected.proof_ref || '—'],
          ['Alasan keputusan',selected.decision_reason || '—'],
          ['ID pengajuan',selected.id],
        ].map(([key,value])=><div key={key} className="flex justify-between gap-4 border-b border-gold/10 py-2 text-sm"><span className="text-muted-foreground">{key}</span><span className="max-w-[60%] break-all text-right">{value}</span></div>)}
        <Button className="mt-5 w-full" onClick={()=>setSelected(null)}>Tutup</Button>
      </section>
    </div>}
    {!isOwner && <p className="mt-2 text-xs text-muted-foreground">Riwayat mengikuti hak akses akun yang sedang masuk.</p>}
  </section>;
}
