import { CheckCircle2, ClipboardList, History, ReceiptText, ShieldCheck, UserRound, Wallet, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { rpc } from '@/lib/data-live';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, AlertDialogFooter } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { rupiah } from '@/lib/data-contoh';
import type { Database } from '@/integrations/supabase/types';

type Deposit = Database['public']['Tables']['finance_deposits']['Row'];
type Session = Database['public']['Tables']['finance_cash_sessions']['Row'];
type Employee = Database['public']['Tables']['employees']['Row'];
type Bank = Database['public']['Tables']['finance_bank_accounts']['Row'];

const rupiahResmi = (value: unknown): string => {
  if (value === null || value === undefined || value === '' ||
      (typeof value !== 'string' && typeof value !== 'number')) return 'Belum tercatat';
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? rupiah(number) : 'Belum terverifikasi';
};
const nilai = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '' ||
      (typeof value !== 'string' && typeof value !== 'number')) return null;
  const num = Number(value);
  return Number.isSafeInteger(num) && num >= 0 ? num : null;
};
const snapshotOf = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const waktuWib = (iso: string | null) => iso
  ? new Date(iso).toLocaleString('id-ID', { timeZone:'Asia/Jakarta', dateStyle:'medium', timeStyle:'short' }) + ' WIB'
  : 'Belum diputuskan';
const statusNames: Record<string,string> = {
  DITERIMA:'DITERIMA OWNER',
  MENUNGGU_KONFIRMASI_OWNER:'MENUNGGU OWNER',
  DITOLAK:'DITOLAK',
  BELUM_DITERIMA:'BELUM DITERIMA',
};

function Detail({name,value}: {name:string;value:string}) {
  return <div className="kf-setoran-history-detail-row">
    <dt>{name}</dt><dd>{value}</dd>
  </div>;
}
function Group({title,icon:Icon,children}:{title:string;icon:LucideIcon;children:ReactNode}) {
  return <section className="kf-setoran-history-section">
    <h3 className="kf-setoran-history-section-title"><Icon size={16} aria-hidden="true"/>{title}</h3>
    <dl>{children}</dl>
  </section>;
}

export function SetoranHistoryDetailDialog({
  selected,onClose,sessions,employees,banks,
}: {
  selected:Deposit|null;
  onClose:()=>void;
  sessions:readonly Session[];
  employees:readonly Employee[];
  banks:readonly Bank[];
}) {
  const session = selected ? sessions.find(item=>item.id===selected.session_id) : undefined;
  const snap = snapshotOf(session?.closing_snapshot);
  const isAuto = snap['settlement_mode'] === 'SYSTEM_CALCULATED';
  const method = selected?.method.trim().toUpperCase() ?? '';
  const staff = selected ? employees.find(item=>item.user_id===selected.submitted_by) : undefined;
  const confirmer = selected ? employees.find(item=>item.user_id===selected.confirmed_by) : undefined;
  // Decision is exclusively an Owner action in finance SQL. Do not show UUID
  // in place of a name when Owner is not an employee record.
  const confirmerName = !selected?.confirmed_by ? 'Belum diputuskan' : confirmer
    ? `${confirmer.name} · ${confirmer.employee_id}`
    : 'Owner (Pemilik)';
  const bank = selected?.bank_account_id
    ? banks.find(item=>item.id===selected.bank_account_id) : undefined;
  const officialSetoran = useQuery({
    queryKey:['finance-setoran-history-session-total',selected?.session_id],
    enabled: Boolean(selected),
    queryFn: async () => {
      const { data,error } = await rpc('read_visible_finance_deposit_totals_v2');
      if(error) throw Error(error.message);
      if(!Array.isArray(data)) throw Error('Rekonsiliasi penerimaan Setoran belum tersedia');
      const row = data.find((item:Record<string,unknown>) => item.session_id===selected?.session_id);
      if(!row) throw Error('Sesi tidak ditemukan pada rekap penerimaan yang diizinkan');
      const received = Number(row.accepted_total);
      const count = Number(row.pending_count);
      if(!Number.isSafeInteger(received) || received<0 ||
         !Number.isSafeInteger(count) || count<0) throw Error('Rekap Setoran belum dapat diverifikasi');
      return { received, pendingCount:count };
    },
    staleTime:15_000,
    refetchOnWindowFocus:true,
  });
  // Raw deposit rows may be RLS-filtered by employee. Use the authorized
  // session aggregate rather than presenting a partial set as total received.
  const received = officialSetoran.data?.received ?? null;
  const pendingCount = officialSetoran.data?.pendingCount ?? null;
  const split = snap['allocation_mode']==='SETOR_DIBAWA';
  const historicCash = nilai(snap['setor_cash']);
  const historicTransfer = nilai(snap['setor_transfer']);
  const planned = split ? nilai(snap['setoran_terencana'])
    : historicCash === null && historicTransfer === null ? null
    : (historicCash ?? 0) + (historicTransfer ?? 0);
  const carried = nilai(snap['dibawa']);
  const officialCash = nilai(isAuto ? snap['wajib_setor_cash'] : snap['physical_cash_count']);
  const remaining = planned === null || received === null ? null : planned-received;
  const sameMethod = method==='TRANSFER' ? nilai(snap['setor_transfer']) : nilai(snap['setor_cash']);

  return <AlertDialog open={selected!==null} onOpenChange={open=>{if(!open)onClose();}}>
    <AlertDialogContent data-deposit-history-premium
      className="kf-closing-confirm-dialog kf-setoran-history-dialog max-h-[min(92dvh,860px)] w-[calc(100vw-1.25rem)] max-w-[690px] overflow-y-auto rounded-[23px] p-0"
      onPointerDownOutside={event=>event.preventDefault()}>
      {selected && <div>
        <header className="kf-closing-confirm-head px-5 pb-5 pt-6 sm:px-7 sm:pt-7">
          <div className="flex items-center gap-3">
            <span className="kf-closing-confirm-seal flex size-12 shrink-0 items-center justify-center rounded-2xl"><ReceiptText size={23} aria-hidden="true"/></span>
            <div className="min-w-0">
              <span className="kf-closing-confirm-eyebrow block text-[10px] font-bold uppercase tracking-[.18em]">Baturaden 25 Homestay · Arsip Keuangan</span>
              <AlertDialogTitle className="mt-1 font-serif text-[24px] font-semibold sm:text-[29px]">Detail Riwayat Setoran</AlertDialogTitle>
            </div>
          </div>
          <AlertDialogDescription className="mt-3 text-[13px] leading-relaxed">
            Rincian pengajuan, konfirmasi Owner, dan kaitannya dengan Closing. Semua informasi bersifat baca saja.
          </AlertDialogDescription>
        </header>
        <div className="px-5 pb-6 sm:px-7 sm:pb-7">
          <div className="kf-closing-confirm-hero rounded-2xl px-4 py-5 text-center">
            <p className="text-xs font-semibold uppercase tracking-[.14em]">Nominal Setoran</p>
            <strong className="mt-1 block text-[clamp(27px,6vw,40px)] font-black tabular-nums">{rupiahResmi(selected.amount)}</strong>
            <span data-status={selected.status} className="kf-setoran-history-status mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold">
              <CheckCircle2 size={15} aria-hidden="true"/>{statusNames[selected.status] ?? selected.status}
            </span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Group title="Informasi Setoran" icon={Wallet}>
              <Detail name="Metode" value={method==='TRANSFER'?'Transfer Bank':'Cash / Tunai'}/>
              <Detail name="Sesi Operasional" value={session?.operational_date ?? 'Tidak ditemukan'}/>
              <Detail name="Status sesi" value={session?.status ?? 'Tidak ditemukan'}/>
              <Detail name="Diajukan (WIB)" value={waktuWib(selected.created_at)}/>
              {bank && <Detail name="Rekening" value={`${bank.bank_name} · ${bank.account_number} · ${bank.account_name}`}/>}
              <Detail name="Referensi" value={selected.proof_ref||'Tidak ada referensi'}/>
            </Group>
            <Group title="Petugas & Persetujuan" icon={UserRound}>
              <Detail name="Pengaju" value={staff?`${staff.name} · ${staff.employee_id}`:'Petugas tidak tersedia'}/>
              <Detail name="Diputuskan (WIB)" value={waktuWib(selected.confirmed_at)}/>
              <Detail name="Dikonfirmasi oleh" value={confirmerName}/>
              <Detail name="Alasan keputusan" value={selected.decision_reason?.trim() || 'Tidak ada catatan keputusan'}/>
            </Group>
          </div>
          <section className="kf-setoran-history-section mt-4">
            <h3 className="kf-setoran-history-section-title"><ClipboardList size={16} aria-hidden="true"/>Rekonsiliasi dengan Closing</h3>
            <dl>
              <Detail name={isAuto?'Wajib Setor Cash (Sistem)':'Cash Fisik Closing (Historis)'} value={rupiahResmi(officialCash)}/>
              <Detail name="Alokasi Setoran Cash/Transfer" value={rupiahResmi(planned)}/>
              <Detail name="Alokasi Setor metode ini" value={rupiahResmi(sameMethod)}/>
              <Detail name="Saldo Dibawa ke sesi berikutnya" value={rupiahResmi(carried)}/>
              <Detail name="Setoran yang sudah diterima Owner (sesi ini)" value={rupiahResmi(received)}/>
              <Detail name="Jumlah pengajuan menunggu (sesi ini)" value={pendingCount===null?'Belum terverifikasi':String(pendingCount)+' pengajuan'}/>
              <Detail name="Sisa Setoran setelah persetujuan Owner" value={remaining===null?'Belum terverifikasi':rupiah(remaining)}/>
            </dl>
            <p className="mt-3 text-xs leading-relaxed text-[#cdbb9a]">
              {isAuto ? 'Saldo Dibawa bukan penerimaan baru. Setoran dinyatakan diterima hanya berdasarkan keputusan Owner yang tercatat.' :
                'Ini adalah Closing dengan format historis. Komponen yang tidak tersedia pada snapshot lama ditandai Belum tercatat, bukan diisi dengan perkiraan.'}
            </p>
          </section>
          {officialSetoran.isError && <p role="alert" className="mt-3 text-xs text-amber-200">Total Setoran sesi belum dapat diverifikasi. Periksa kembali akses atau jaringan. Tidak ada angka yang diisi dengan perkiraan.</p>}
          <section className="kf-setoran-history-section mt-4">
            <h3 className="kf-setoran-history-section-title"><History size={16} aria-hidden="true"/>Identitas Audit</h3>
            <dl>
              <Detail name="ID pengajuan" value={selected.id}/>
              <Detail name="ID sesi" value={selected.session_id}/>
            </dl>
          </section>
          <div className="kf-closing-confirm-note mt-4 flex items-start gap-2 rounded-xl p-3 text-xs leading-relaxed">
            <ShieldCheck size={17} className="shrink-0" aria-hidden="true"/>
            <p>Arsip ini menampilkan catatan asli. Membukanya tidak mengubah saldo, Setoran, atau hasil Final Closing.</p>
          </div>
          <AlertDialogFooter className="mt-5">
            <Button type="button" className="kf-closing-confirm-action min-h-11 w-full" onClick={onClose}>Tutup Detail Setoran</Button>
          </AlertDialogFooter>
        </div>
      </div>}
    </AlertDialogContent>
  </AlertDialog>;
}
