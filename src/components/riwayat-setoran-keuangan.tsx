import { PremiumSelect } from '@/components/premium-select';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ClipboardList, CheckCircle2, Clock3 } from 'lucide-react';
import { rupiah } from '@/lib/data-contoh';
import { nilaiSetoran, setoranEfektif } from '@/lib/setoran-efektif';
import { SetoranHistoryDetailDialog } from '@/components/setoran-history-detail-dialog';
import type { Database } from '@/integrations/supabase/types';

type Deposit = Database['public']['Tables']['finance_deposits']['Row'];
type CashSession = Database['public']['Tables']['finance_cash_sessions']['Row'];
type Employee = Database['public']['Tables']['employees']['Row'];
type Bank = Database['public']['Tables']['finance_bank_accounts']['Row'];

const wib = (date?: string | null) => date
  ? new Date(date).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) + ' WIB'
  : '—';
const labels: Record<string, string> = {
  MENUNGGU_KONFIRMASI_OWNER: 'MENUNGGU OWNER',
  DITERIMA: 'DITERIMA OWNER',
  DITOLAK: 'DITOLAK',
  BELUM_DITERIMA: 'BELUM DITERIMA',
};
export function RiwayatSetoranKeuangan({ deposits, sessions, employees, banks, loading, error, isOwner }: {
  deposits: Deposit[]; sessions: CashSession[]; employees: Employee[]; banks: Bank[];
  loading: boolean; error: string; isOwner: boolean;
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
  return <section data-panel="riwayat-setoran" className="kf-panel kf-setoran-history mt-4">
    <div className="kf-panel-head">
      <div className="kf-panel-heading">
        <span className="ikon-bulat shrink-0 text-gold"><ClipboardList size={21} aria-hidden="true"/></span>
        <div className="min-w-0">
          <h2>Riwayat Setoran Cash & Transfer</h2>
          <p className="text-muted-foreground">Pengajuan dan keputusan Owner untuk seluruh sesi kas, termasuk yang sudah FINAL.</p>
        </div>
      </div>
    </div>
    {error ? <p role="alert" className="kf-setoran-history-error">Riwayat Setoran tidak dapat dimuat: {error}. Total tidak ditampilkan agar tidak menyesatkan.</p>
    : loading ? <p role="status" className="py-5 text-sm">Memuat riwayat Setoran…</p>
    : <>
      <div className="kf-setoran-history-kpis">
        <div className="kf-setoran-history-kpi" data-status="DITERIMA">
          <span className="kf-setoran-history-kpi-icon"><CheckCircle2 size={20} aria-hidden="true"/></span>
          <div><span>Diterima Owner</span><strong className="tabular-nums">{rupiah(nilaiSetoran(approved))}</strong>
            <small>{approved.length} setoran dikonfirmasi</small></div>
        </div>
        <div className="kf-setoran-history-kpi" data-status="MENUNGGU">
          <span className="kf-setoran-history-kpi-icon"><Clock3 size={20} aria-hidden="true"/></span>
          <div><span>Menunggu Keputusan</span><strong className="tabular-nums">{rupiah(nilaiSetoran(pending))}</strong>
            <small>{pending.length} pengajuan menunggu Owner</small></div>
        </div>
      </div>
      <div className="kf-setoran-history-filters">
        <PremiumSelect aria-label="Filter status Setoran" value={filter}
          onChange={e=>{setFilter(e.target.value);setPage(0);}}>
          <option value="SEMUA">Semua status</option>
          {(['DITERIMA', 'MENUNGGU_KONFIRMASI_OWNER'] as const).map(status =>
            <option key={status} value={status}>{labels[status]}</option>)}
        </PremiumSelect>
        <input aria-label="Cari Setoran" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}
          placeholder="Cari tanggal sesi, petugas, metode, atau referensi" />
      </div>
      <div className="kf-setoran-history-table" role="region" aria-label="Daftar Riwayat Setoran" tabIndex={0}>
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead><tr>
            <th>Pengajuan WIB</th><th>Sesi</th><th>Petugas</th>
            <th>Metode</th><th className="text-right">Nominal</th>
            <th>Status Owner</th><th className="text-center">Detail</th>
          </tr></thead>
          <tbody>
            {pageRows.map(d=><tr key={d.id}>
              <td className="whitespace-nowrap">{wib(d.created_at)}</td>
              <td><strong>{bySession.get(d.session_id)?.operational_date ?? d.session_id.slice(0,8)}</strong>
                {bySession.get(d.session_id)?.status === 'FINAL' && <small className="kf-setoran-history-session-status">FINAL</small>}
              </td>
              <td>{byUser.get(d.submitted_by) ?? d.submitted_by.slice(0,8)}</td>
              <td><span className="kf-setoran-history-method">{d.method.toUpperCase()==='CASH'?'Cash':d.method}</span></td>
              <td className="text-right tabular-nums font-bold">{rupiah(Number(d.amount))}</td>
              <td><span className="kf-setoran-history-badge" data-status={d.status}>{labels[d.status] ?? d.status}</span>
                <small className="kf-setoran-history-decision">{d.confirmed_at ? wib(d.confirmed_at) : 'Belum ada keputusan'}</small>
              </td>
              <td className="text-center"><Button type="button" size="sm" variant="outline"
                aria-label={`Lihat detail Setoran tanggal ${bySession.get(d.session_id)?.operational_date??'sesi'}`}
                onClick={()=>setSelected(d)}>Lihat</Button></td>
            </tr>)}
            {!pageRows.length && <tr><td colSpan={7} className="kf-setoran-history-empty">Tidak ada Setoran untuk filter ini.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="kf-setoran-history-pager">
        <span>{visible.length} setoran · Halaman {page+1}</span>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Sebelumnya</Button>
          <Button type="button" size="sm" variant="outline" disabled={(page+1)*15>=visible.length} onClick={()=>setPage(p=>p+1)}>Berikutnya</Button>
        </div>
      </div>
    </>}
    <SetoranHistoryDetailDialog selected={selected} onClose={() => setSelected(null)}
      sessions={sessions} employees={employees} banks={banks}/>
    {!isOwner && <p className="mt-2 text-xs text-muted-foreground">Riwayat mengikuti hak akses akun yang sedang masuk.</p>}
  </section>;
}
