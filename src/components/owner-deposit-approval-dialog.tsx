import { useEffect, useState } from 'react';
import { AlertTriangle, CalendarDays, CheckCircle2, ClipboardCheck, Clock3, LockKeyhole, ShieldCheck, XCircle } from 'lucide-react';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { rupiah } from '@/lib/data-contoh';
import { reviewOwnerDeposit } from '@/lib/finance-deposit-approval-review';
import type { Database } from '@/integrations/supabase/types';

type Deposit = Database['public']['Tables']['finance_deposits']['Row'];
type Session = Database['public']['Tables']['finance_cash_sessions']['Row'];
type Employee = Database['public']['Tables']['employees']['Row'];
type Bank = Database['public']['Tables']['finance_bank_accounts']['Row'];
export type DepositDecision = 'DITERIMA' | 'DITOLAK' | 'BELUM_DITERIMA';

const wib = (value?: string | null) => value
  ? new Date(value).toLocaleString('id-ID', { timeZone:'Asia/Jakarta', dateStyle:'medium', timeStyle:'short' }) + ' WIB'
  : 'Belum tercatat';
const money = (value: number | null) => value === null || !Number.isFinite(value) ? 'Belum tercatat' : rupiah(value);

function AmountDetail({ label, amount, note }: { label:string; amount:number | null; note?:string }) {
  return <div className="kf-owner-review-detail">
    <dt>{label}</dt><dd>{money(amount)}{note && <small>{note}</small>}</dd>
  </div>;
}
function SnapshotDetail({ label, value }: { label: string; value: unknown }) {
  const n = value === null || value === undefined || value === '' ? null : Number(value);
  const amount = n !== null && Number.isSafeInteger(n) ? n : null;
  return <AmountDetail label={label} amount={amount}/>;
}

export function OwnerDepositApprovalDialog({
  selected, sessions, deposits, employees, banks, busy, onClose, onDecision,
}: {
  selected: Deposit | null;
  sessions: Session[];
  deposits: Deposit[];
  employees: Employee[];
  banks: Bank[];
  busy: boolean;
  onClose: () => void;
  onDecision: (id: string, status: DepositDecision, reason: string) => Promise<{ ok:boolean; error?:string }>;
}) {
  const [choice, setChoice] = useState<DepositDecision | null>(null);
  const [confirmedReceipt, setConfirmedReceipt] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setChoice(null); setConfirmedReceipt(false); setReason(''); setError(''); setPending(false);
  }, [selected?.id]);

  const session = sessions.find(row => row.id === selected?.session_id);
  const review = selected ? reviewOwnerDeposit(selected,session,deposits,sessions) : null;
  const employee = employees.find(row => row.user_id === selected?.submitted_by);
  const bank = banks.find(row => row.id === selected?.bank_account_id);
  const canSubmit = Boolean(selected && choice && !busy && !pending &&
    (choice === 'DITERIMA'
      ? review?.canAccept && confirmedReceipt
      : reason.trim().length >= 8));

  async function submit() {
    if (!selected || !choice || !canSubmit) return;
    setPending(true);
    setError('');
    try {
      const result = await onDecision(selected.id, choice, choice === 'DITERIMA' ? '' : reason.trim());
      if (result.ok) onClose();
      else setError(result.error ?? 'Keputusan belum tercatat. Periksa status terkini sebelum mengulang.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Keputusan belum dapat diverifikasi. Periksa kembali status Setoran.');
    } finally {
      setPending(false);
    }
  }

  return <AlertDialog open={selected !== null} onOpenChange={(open) => {
    if (!open && !busy && !pending) onClose();
  }}>
    <AlertDialogContent data-owner-setoran-approval-dialog
      className="kf-closing-confirm-dialog kf-owner-review-dialog max-h-[min(92dvh,850px)] w-[calc(100vw-1.5rem)] max-w-[620px] overflow-y-auto rounded-[24px] p-0"
      onEscapeKeyDown={(event) => { if (busy || pending) event.preventDefault(); }}>
      <div className="kf-closing-confirm-head px-5 pb-5 pt-6 sm:px-7 sm:pt-7">
        <div className="flex items-center gap-3">
          <span className="kf-closing-confirm-seal flex size-12 shrink-0 items-center justify-center rounded-2xl">
            <ClipboardCheck size={23} aria-hidden="true"/>
          </span>
          <div className="min-w-0">
            <span className="kf-closing-confirm-eyebrow block text-[10px] font-bold uppercase tracking-[.2em]">Baturaden 25 Homestay · Owner</span>
            <AlertDialogTitle className="mt-1 font-serif text-[25px] font-semibold leading-tight sm:text-[29px]">Periksa Setoran</AlertDialogTitle>
          </div>
        </div>
        <AlertDialogDescription className="mt-3 text-[13px] leading-relaxed">
          Periksa pengajuan, pembagian Closing, dan bukti penerimaan sebelum memberikan keputusan.
        </AlertDialogDescription>
      </div>
      {selected && review && <div className="px-5 pb-6 sm:px-7 sm:pb-7">
        <div className="kf-closing-confirm-hero rounded-2xl px-4 py-5 text-center">
          <p className="text-xs font-semibold uppercase tracking-[.15em]">Nominal Setoran Diajukan</p>
          <strong className="mt-2 block text-[clamp(27px,6vw,39px)] font-black tabular-nums leading-tight">{money(review.amount)}</strong>
          <span className="mt-2 inline-flex items-center gap-2 text-xs"><Clock3 size={13}/> Menunggu keputusan Owner</span>
        </div>
        <div className="kf-owner-review-meta mt-3 rounded-xl p-4 text-xs">
          <div><span><CalendarDays size={14} aria-hidden="true"/> Sesi operasional</span><strong>{session?.operational_date ?? 'Tidak ditemukan'} · {session?.status ?? '—'}</strong></div>
          <div><span>Petugas pengaju</span><strong>{employee ? `${employee.name} · ${employee.employee_id}` : 'Nama petugas tidak tersedia'}</strong></div>
          <div><span>Waktu pengajuan</span><strong>{wib(selected.created_at)}</strong></div>
          <div><span>Metode Setoran</span><strong>{review.method === 'TRANSFER' ? 'Transfer Bank' : review.method === 'CASH' ? 'Cash / Tunai' : 'Tidak dikenal'}</strong></div>
          {selected.method.toUpperCase() === 'TRANSFER' && <div><span>Rekening tujuan</span><strong>{bank ? `${bank.bank_name} · ${bank.account_number} · ${bank.account_name}` : 'Rekening tidak dicatat'}</strong></div>}
          {selected.proof_ref && <div><span>Referensi / bukti</span><strong className="break-all">{selected.proof_ref}</strong></div>}
          <div><span>ID pengajuan</span><strong className="break-all font-mono text-[11px]">{selected.id}</strong></div>
        </div>

        <h3 className="mt-5 text-sm font-bold text-[#f5d99b]">Rekonsiliasi dengan Closing</h3>
        <dl className="kf-owner-review-ledger mt-2 rounded-xl p-4">
          <SnapshotDetail label="Total Pendapatan Sesi" value={review.snapshot?.['total_gross']}/>
          <SnapshotDetail label="Komisi Resmi Sesi" value={review.snapshot?.['commission_due']}/>
          <AmountDetail label="Wajib Setor Cash dari sistem" amount={review.wajibSetor}/>
          <AmountDetail label="Saldo Dibawa ke sesi berikutnya" amount={review.dibawa}/>
          <AmountDetail label="Alokasi Setor sesuai metode" amount={review.allocated} note={review.method === 'TRANSFER'?'Dana Cash yang disetorkan via Transfer':'Setor tunai'}/>
          <AmountDetail label="Sudah diterima Owner (metode ini)" amount={review.acceptedAmount}/>
          <AmountDetail label="Sisa alokasi metode ini" amount={review.left}/>
          <div className="kf-owner-review-ledger-total">
            <dt>Pengajuan yang sedang diperiksa</dt>
            <dd>{money(review.amount)}</dd>
          </div>
        </dl>
        <p className="mt-2 text-xs leading-relaxed text-[#bfb49f]">Pada sesi ini terdapat {review.pendingCount} pengajuan menunggu ({rupiah(review.totalPending)}). Total yang sudah diterima Owner dari sesi ini {rupiah(review.receivedTotal)}. Nilai Dibawa bukan Setoran dan tidak menambah omzet berikutnya.</p>
        {review.problems.length > 0 && <div role="alert" className="kf-owner-review-warning mt-4 rounded-xl p-3 text-xs leading-relaxed">
          <div className="mb-2 flex items-center gap-2 font-bold"><AlertTriangle size={16}/> Perlu pemeriksaan sebelum menyetujui</div>
          <ul className="list-disc space-y-1 pl-5">{review.problems.map(problem=><li key={problem}>{problem}</li>)}</ul>
          <p className="mt-2">Tombol Terima dinonaktifkan. Owner masih dapat memilih Tolak atau Belum diterima dengan alasan.</p>
        </div>}
        <div className="kf-closing-confirm-note mt-4 flex gap-3 rounded-xl p-3 text-xs leading-relaxed">
          <LockKeyhole size={16} className="mt-0.5 shrink-0" aria-hidden="true"/>
          <p><strong>Menekan Terima berarti Owner menyatakan setoran benar-benar sudah diterima.</strong> Pengajuan bukan bukti penerimaan. Nominal tidak dapat diedit dari popup ini.</p>
        </div>

        {review.isLegacyAllCarried && (
          <p role="alert" className="kf-owner-review-warning mt-4 rounded-xl p-3 text-xs leading-relaxed">
            <strong>Rekonsiliasi Wajib Setor dari saldo dibawa.</strong> Closing lama tetap FINAL.
            Jika Owner benar-benar menerima uang ini, saldo awal sesi penerus {review.successorDate ?? 'yang belum terverifikasi'}
            akan dikurangi sebesar {money(review.amount)} secara atomik agar tidak dihitung dua kali.
            Jangan menyetujui sebelum uang tunai atau bukti transfer benar-benar diterima.
          </p>
        )}
        <h3 className="mt-5 text-sm font-bold text-[#f5d99b]">Keputusan Owner</h3>
        <div role="group" aria-label="Pilih keputusan Setoran" className="mt-2 grid grid-cols-3 gap-2">
          {([
            {status:'DITERIMA' as const,label:'Terima',icon:CheckCircle2},
            {status:'BELUM_DITERIMA' as const,label:'Belum diterima',icon:Clock3},
            {status:'DITOLAK' as const,label:'Tolak',icon:XCircle},
          ]).map(({status,label,icon:Icon})=><button type="button" key={status} disabled={busy||pending||status==='DITERIMA'&&!review.canAccept}
            aria-pressed={choice===status}
            className={`kf-owner-review-choice rounded-xl px-2 py-3 text-[11px] font-semibold sm:text-xs ${choice===status?'kf-owner-review-choice-active':''}`}
            onClick={()=>{setChoice(status);setConfirmedReceipt(false);setError('');}}>
            <Icon className="mx-auto mb-1 size-[17px]" aria-hidden="true"/>{label}
          </button>)}
        </div>
        {choice === 'DITERIMA' && <label className="kf-owner-review-check mt-4 flex cursor-pointer items-start gap-3 rounded-xl p-3 text-xs leading-relaxed">
          <input type="checkbox" checked={confirmedReceipt} disabled={busy||pending||!review.canAccept} onChange={e=>setConfirmedReceipt(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-[#e5bf73]"/>
          <span>Saya sudah memeriksa dan memastikan uang Cash atau bukti Transfer sebesar <strong>{money(review.amount)}</strong> benar-benar diterima Owner.</span>
        </label>}
        {(choice === 'DITOLAK' || choice === 'BELUM_DITERIMA') && <label className="mt-4 block text-xs leading-relaxed text-[#e8d9b9]">
          <span className="mb-2 block font-semibold">Alasan keputusan (wajib)</span>
          <textarea value={reason} maxLength={500} rows={3} disabled={busy||pending}
            onChange={e=>setReason(e.target.value)}
            className="kf-owner-review-reason w-full resize-y rounded-xl p-3 text-sm"
            placeholder={choice==='DITOLAK'?'Jelaskan alasan Setoran ditolak…':'Jelaskan mengapa uang belum diterima…'}/>
          <span className="mt-1 block text-[#bfb49f]">Minimal 8 karakter. Alasan dicatat dalam riwayat keputusan.</span>
        </label>}
        {error && <p role="alert" aria-live="assertive" className="mt-3 rounded-xl border border-red-400/40 bg-red-950/40 p-3 text-xs text-red-100">{error}</p>}
        <AlertDialogFooter className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:space-x-0">
          <Button type="button" variant="outline" className="kf-closing-confirm-cancel min-h-11 sm:min-w-[120px]" disabled={busy||pending} onClick={onClose}>Batal</Button>
          <Button type="button" className="kf-closing-confirm-action min-h-11 gap-2 sm:min-w-[220px]" disabled={!canSubmit}
            onClick={()=>void submit()}>
            <ShieldCheck size={17} aria-hidden="true"/>{pending||busy?'Memproses…':choice==='DITERIMA'?'Konfirmasi Diterima':choice==='DITOLAK'?'Konfirmasi Tolak':choice==='BELUM_DITERIMA'?'Simpan Belum Diterima':'Pilih Keputusan'}
          </Button>
        </AlertDialogFooter>
      </div>}
    </AlertDialogContent>
  </AlertDialog>;
}
