import { PremiumSelect } from '@/components/premium-select';
import { usePremiumConfirmation } from '@/components/premium-confirmation';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BedDouble, Brush, CheckCircle2, ChevronDown, ChevronRight, ClipboardCheck,
  ClipboardList, Clock3, History, Info, Package, TriangleAlert, X,
} from 'lucide-react';
import { Kerangka } from '@/components/kerangka';
import { Button } from '@/components/ui/button';
import { ChecklistHousekeeping } from '@/components/checklist-housekeeping';
import { PerawatanBerkala } from '@/components/perawatan-berkala';
import { HousekeepingStockIssues } from '@/components/housekeeping-stock-issues';
import { housekeepingShortageNote } from '@/lib/housekeeping-queue';
import { useTable } from '@/lib/data-live';
import { usePeran } from '@/lib/peran';
import { supabase } from '@/integrations/supabase/client';
import { meta } from '@/lib/meta';
import type { Database } from '@/integrations/supabase/types';
import '@/components/housekeeping.css';
import '@/components/housekeeping-v2.css';

type Room = Database['public']['Tables']['rooms']['Row'];
type SummaryStatus = 'dirty' | 'cleaning' | 'ready' | 'occupied';
type BagianHk = 'beranda' | 'status' | 'checklist' | 'perlengkapan' | 'perawatan' | 'riwayat';
const sections: { kode: BagianHk; label: string; Icon: typeof BedDouble }[] = [
  { kode: 'beranda', label: 'Beranda', Icon: BedDouble },
  { kode: 'status', label: 'Kamar', Icon: BedDouble },
  { kode: 'checklist', label: 'Tugas', Icon: ClipboardCheck },
  { kode: 'riwayat', label: 'Riwayat', Icon: History },
  { kode: 'perlengkapan', label: 'Perlengkapan', Icon: Package },
];
const statusLabel: Record<string, string> = {
  dirty: 'Perlu Dibersihkan', cleaning: 'Sedang Dibersihkan',
  ready: 'Siap', occupied: 'Terisi', maintenance: 'Dalam Perbaikan',
};
const todayWib = (value: string) => new Date(value).toLocaleString('id-ID', {
  timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit',
});
function roomOrder(a: Room, b: Room) {
  return a.room_number.localeCompare(b.room_number, 'id', { numeric: true });
}
function priorityOrder(a: Room, b: Room) {
  const priority = (room: Room) => room.status === 'cleaning' ? 0 : 1;
  return priority(a) - priority(b) || roomOrder(a, b);
}

export const Route = createFileRoute('/housekeeping')({
  validateSearch: (search: Record<string, unknown>): { bagian?: BagianHk | undefined } => ({
    bagian: sections.some((item) => item.kode === search['bagian'])
      ? search['bagian'] as BagianHk : undefined,
  }),
  head: () => meta('Housekeeping', 'Pekerjaan pembersihan dan perawatan Baturaden 25 Homestay.'),
  component: Halaman,
});

function Halaman() {
  const askConfirmation = usePremiumConfirmation();
  const { posisiKode } = usePeran();
  const { bagian: requestedSection } = Route.useSearch();
  const bagian = requestedSection ?? 'beranda';
  const canAdvance = posisiKode === 'housekeeping' || posisiKode === 'owner' || posisiKode === 'supervisor';
  const canOverride = posisiKode === 'owner' || posisiKode === 'supervisor';

  const rooms = useTable('rooms');
  const roomTypes = useTable('room_types');
  const history = useTable('housekeeping_history');
  const maintenance = useTable('housekeeping_maintenance');
  const linenChecks = useTable('hk_linen_inspections');
  const checklists = useTable('housekeeping_checklists');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedSummaryStatus, setSelectedSummaryStatus] = useState<SummaryStatus | null>(null);
  const statusDialogCloseRef = useRef<HTMLButtonElement>(null);
  const [roomHistoryOpen, setRoomHistoryOpen] = useState(false);
  const [checklistRoomId, setChecklistRoomId] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [historyView, setHistoryView] = useState<'all' | 'cleaning' | 'maintenance'>('all');
  const [completion, setCompletion] = useState<{
    roomNumber: string; status: string; checkedResult: 'passed' | 'needs_action';
  } | null>(null);

  const activeRooms = useMemo(() => rooms.rows.filter((room) => room.active && room.room_number !== '01'), [rooms.rows]);
  const latestChecklist = useMemo(() => {
    const result = new Map<string, (typeof checklists.rows)[number]>();
    checklists.rows.forEach((item) => {
      const previous = result.get(item.room_id);
      if (!previous || item.created_at > previous.created_at) result.set(item.room_id, item);
    });
    return result;
  }, [checklists.rows]);
  const priorityRooms = useMemo(() => activeRooms
    .filter(room => room.status === 'dirty' || room.status === 'cleaning')
    .sort(priorityOrder), [activeRooms]);
  const selectedRoom = activeRooms.find(room => room.id === selectedRoomId);
  // Room detail must remain usable before any linen history exists.
  const lastLinenChange = selectedRoom ? maintenance.rows
    .filter(item => item.room_id === selectedRoom.id && item.work_type === 'linen')
    .sort((a,b)=>b.performed_at.localeCompare(a.performed_at))[0] : undefined;
  const lastLinenCheck = selectedRoom ? linenChecks.rows
    .filter(item => item.room_id === selectedRoom.id)
    .sort((a,b)=>String(b.inspected_at).localeCompare(String(a.inspected_at)))[0] : undefined;
  const statusRooms = selectedSummaryStatus
    ? activeRooms.filter(room => room.status === selectedSummaryStatus).sort(roomOrder) : [];
  const checklistRoom = activeRooms.find(room => room.id === checklistRoomId);
  const getType = (room: Room) => roomTypes.rows.find(type => type.id === room.room_type_id)?.name ?? 'Tipe belum tersedia';
  const roomHistory = (id: string) => history.rows.filter(row => row.room_id === id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const linenRoomChecks = (id: string) => linenChecks.rows
    .filter(item => item.room_id === id)
    .sort((a,b) => String(b.inspected_at).localeCompare(String(a.inspected_at)));
  const visibleRooms = bagian === 'checklist' ? priorityRooms :
    [...activeRooms].sort(roomOrder).filter(room =>
      (statusFilter === 'all' || room.status === statusFilter) &&
      (typeFilter === 'all' || room.room_type_id === typeFilter));

  useEffect(() => {
    setSelectedRoomId(null);
    setSelectedSummaryStatus(null);
    setRoomHistoryOpen(false);
  }, [bagian]);
  useEffect(() => {
    if (!selectedSummaryStatus) return;
    statusDialogCloseRef.current?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedSummaryStatus(null);
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [selectedSummaryStatus]);
  useEffect(() => {
    if (!selectedRoomId) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !processingId) setSelectedRoomId(null);
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [selectedRoomId, processingId]);

  function openRoom(id: string) {
    setMessage('');
    setSelectedSummaryStatus(null);
    setRoomHistoryOpen(false);
    setSelectedRoomId(id);
  }
  async function refreshStatus() {
    await Promise.all([
      rooms.refresh({ throwOnError: true }),
      history.refresh({ throwOnError: true }),
      checklists.refresh({ throwOnError: true }),
      // This table is absent until the staged 72h migration reaches LIVE.
      // Do not block room status/legacy checklist refresh during the cutover.
      linenChecks.refresh(),
      maintenance.refresh({ throwOnError: true }),
    ]);
  }
  async function startCleaning(room: Room) {
    if (!canAdvance || room.status !== 'dirty' || processingId) return;
    setProcessingId(room.id);
    setMessage('');
    try {
      const { error } = await supabase.rpc('advance_room_cleaning', { _room_id: room.id });
      if (error) { setMessage(error.message); return; }
      try {
        await refreshStatus();
        setMessage('Pembersihan Kamar ' + room.room_number + ' dimulai.');
      } catch {
        setMessage('Pembersihan telah diproses server, tetapi status terbaru gagal dimuat. Muat ulang halaman sebelum melanjutkan.');
      }
    } catch {
      setMessage('Koneksi terganggu. Periksa kembali status kamar sebelum mencoba lagi.');
    } finally {
      setProcessingId(null);
    }
  }
  async function overrideReady(room: Room) {
    if (!canOverride || !['dirty', 'cleaning'].includes(room.status) || processingId) return;
    setProcessingId(room.id);
    setMessage('');
    try {
      const reason = await askConfirmation({ title: 'Konfirmasi Override Kamar ' + room.room_number,
        description: 'OWNER / SUPERVISOR — Tindakan ini melewati Checklist normal, termasuk Pemeriksaan Sprei 72 jam. Gunakan hanya setelah memastikan kebersihan kamar secara langsung.', reasonRequired: true, confirmLabel: 'Konfirmasi Override', danger: true });
      if (!reason?.trim()) return;
      const { error } = await supabase.rpc('override_room_ready', { _room_id: room.id, _note: reason.trim() });
      if (error) { setMessage(error.message); return; }
      await refreshStatus();
      setMessage('Status kamar telah diperbarui sesuai hasil server.');
    } catch {
      setMessage('Status akhir belum dapat dipastikan. Muat ulang sebelum mencoba lagi.');
    } finally {
      setProcessingId(null);
    }
  }
  async function savedChecklist(room: Room, result: 'passed' | 'needs_action') {
    await refreshStatus();
    // Never infer READY from client-side answers. Read the authoritative room status.
    const { data, error } = await supabase.from('rooms').select('status')
      .eq('id', room.id).single();
    if (error || !data) throw new Error('Status kamar terbaru tidak dapat diverifikasi.');
    setSelectedRoomId(null);
    setCompletion({ roomNumber: room.room_number, status: data.status, checkedResult: result });
  }

  return (
    <Kerangka judul="Housekeeping" tanpaJudul>
      <div className="hk-v2">
        <header className="hk-v2-page-header">
          <div>
            <h1>Housekeeping</h1>
            <p>Kelola pembersihan kamar dan pekerjaan operasional.</p>
          </div>
        </header>

        <nav className="hk-v2-tabs" aria-label="Bagian Housekeeping">
          {sections.map(({ kode, label, Icon }) => <Link
            key={kode} to="/housekeeping" search={{ bagian: kode }}
            aria-current={bagian === kode ? 'page' : undefined}>
            <Icon aria-hidden="true" />{label}
          </Link>)}
        </nav>

        {message && !selectedRoom && <div role="status" className="hk-v2-message">
          <Info aria-hidden="true" /> <span>{message}</span>
          <button type="button" aria-label="Tutup pesan" onClick={() => setMessage('')}><X /></button>
        </div>}

        {bagian === 'beranda' && <>
          <section className="hk-v2-overview" aria-label="Ringkasan status kamar">
            {([
              { key: 'dirty', icon: Brush },
              { key: 'cleaning', icon: Clock3 },
              { key: 'ready', icon: CheckCircle2 },
              { key: 'occupied', icon: BedDouble },
            ] as const).map(({ key, icon: Icon }) => {
              const count = activeRooms.filter(room => room.status === key).length;
              return <button type="button" key={key} className="hk-v2-stat" data-state={key}
                disabled={rooms.loading || Boolean(rooms.error)}
                aria-haspopup="dialog"
                aria-label={`Lihat ${count} kamar ${statusLabel[key]}`}
                onClick={() => setSelectedSummaryStatus(key)}>
                <div className="hk-v2-stat-top"><span><Icon aria-hidden="true" /></span>
                  <strong>{rooms.loading || rooms.error ? '—' : count}</strong></div>
                <p>{statusLabel[key]}</p>
              </button>;
            })}
          </section>
          <section className="hk-v2-section" aria-label="Pekerjaan prioritas">
            <div className="hk-v2-section-head"><h2>Pekerjaan Prioritas</h2>
              <Link to="/housekeeping" search={{ bagian: 'checklist' }}>Lihat Tugas <ChevronRight aria-hidden="true" /></Link></div>
            {rooms.loading ? <p className="hk-v2-empty">Memuat pekerjaan…</p> :
              priorityRooms.length ? <div className="hk-v2-priority">
                {priorityRooms.slice(0, 3).map(room =>
                  <button type="button" key={room.id} onClick={() => openRoom(room.id)}
                    className="hk-v2-priority-row">
                    <span className="hk-v2-number">{room.room_number}</span>
                    <span><strong>Kamar {room.room_number}</strong><small>{getType(room)}</small></span>
                    <span className="hk-v2-state" data-state={room.status}>{statusLabel[room.status]}</span>
                    <ChevronRight aria-hidden="true" />
                  </button>)}
              </div> : <p className="hk-v2-empty">Belum ada kamar yang perlu dibersihkan.</p>}
          </section>
        </>}

        {(bagian === 'status' || bagian === 'checklist') && <section className="hk-v2-section">
          <div className="hk-v2-section-head">
            <div><h2>{bagian === 'status' ? 'Daftar Kamar' : 'Tugas Petugas'}</h2>
              <p>{bagian === 'status' ? 'Status dan informasi seluruh kamar.' : 'Pekerjaan aktif ditampilkan lebih dahulu.'}</p></div>
          </div>
          {bagian === 'status' && <div className="hk-v2-filters">
            <label>Status <span><PremiumSelect aria-label="Status kamar" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
              <option value="all">Semua Status</option>
              {Object.entries(statusLabel).map(([value, label]) =>
                <option key={value} value={value}>{label}</option>)}
            </PremiumSelect><ChevronDown aria-hidden="true" /></span></label>
            <label>Tipe Kamar <span><PremiumSelect aria-label="Tipe kamar" value={typeFilter} onChange={event => setTypeFilter(event.target.value)}>
              <option value="all">Semua Tipe</option>
              {roomTypes.rows.filter(type => activeRooms.some(room => room.room_type_id === type.id))
                .map(type => <option key={type.id} value={type.id}>{type.name}</option>)}
            </PremiumSelect><ChevronDown aria-hidden="true" /></span></label>
          </div>}
          {rooms.loading ? <p className="hk-v2-empty">Memuat status kamar…</p> :
            rooms.error ? <p role="alert" className="hk-v2-empty">Data kamar gagal dimuat. Muat ulang halaman.</p> :
            visibleRooms.length ? <div className="hk-v2-rooms">
              {visibleRooms.map(room => {
                const last = roomHistory(room.id)[0];
                const shortage = housekeepingShortageNote(latestChecklist.get(room.id));
                return <button type="button" key={room.id} onClick={() => openRoom(room.id)}
                  className="hk-v2-room-card" aria-label={'Detail Kamar ' + room.room_number}>
                  <div className="hk-v2-room-head">
                    <span className="hk-v2-number">{room.room_number}</span>
                    <span className="hk-v2-room-title"><strong>Kamar {room.room_number}</strong>
                      <small>{getType(room)}</small></span>
                    <span className="hk-v2-state" data-state={room.status}>{statusLabel[room.status] ?? 'Status lain'}</span>
                  </div>
                  <div className="hk-v2-room-foot">
                    <span>{shortage ? <><TriangleAlert aria-hidden="true" /> Ada catatan kendala</> :
                      last?.performed_by_name ? 'Petugas terakhir: ' + last.performed_by_name : 'Belum ada riwayat HK'}</span>
                    <ChevronRight aria-hidden="true" />
                  </div>
                </button>;
              })}
            </div> : <p className="hk-v2-empty">Tidak ada kamar pada pilihan ini.</p>}
        </section>}
        {bagian === 'checklist' && <section className="hk-v2-section">
          <PerawatanBerkala mode="tasks" readOnly={!canAdvance} canAssign={canOverride} mustAssign={posisiKode==='supervisor'} />
        </section>}

        {bagian === 'riwayat' && <section className="hk-v2-section">
          <div className="hk-v2-section-head"><h2>Riwayat Pekerjaan</h2></div>
          <div className="hk-v3-history-topfilter" role="group" aria-label="Filter riwayat Housekeeping">
            {([{key:'all',label:'Semua'}, {key:'cleaning',label:'Pembersihan'},
              {key:'maintenance',label:'Perawatan'}] as const).map(item =>
              <button key={item.key} type="button" aria-pressed={historyView===item.key}
                onClick={()=>setHistoryView(item.key)}>{item.label}</button>)}
          </div>
          <div className="hk-v3-history-combined">
            {historyView !== 'maintenance' && <div><h3>Pembersihan Kamar</h3>
          {history.loading ? <p className="hk-v2-empty">Memuat riwayat…</p> :
            history.error ? <p role="alert" className="hk-v2-empty">Riwayat gagal dimuat.</p> :
            history.rows.length === 0 ? <p className="hk-v2-empty">Belum ada pekerjaan tercatat.</p> :
            <div className="hk-v2-history-list">
              {[...history.rows].sort((a,b) => b.created_at.localeCompare(a.created_at)).slice(0,100).map(item =>
                <article key={item.id}>
                  <div><strong>Kamar {rooms.rows.find(room => room.id === item.room_id)?.room_number ?? '—'}</strong>
                    <span>{item.action === 'start_cleaning' ? 'Mulai dibersihkan' :
                      item.action === 'finish_cleaning' ? 'Selesai dibersihkan' : 'Override siap'}</span></div>
                  <p>{item.performed_by_name} · {item.job_number ?? 'HK legacy'}</p>
                  <time>{todayWib(item.created_at)} WIB</time>
                </article>)}
            </div>}
            </div>}
          {historyView !== 'cleaning' && <div><h3>Perawatan Berkala</h3>
            <PerawatanBerkala mode="history" readOnly canAssign={false} />
          </div>}
          </div>
        </section>}

        {bagian === 'perlengkapan' && canAdvance && <HousekeepingStockIssues
          summary={false} owner={posisiKode === 'owner'} review={canOverride}
          rooms={activeRooms}
          maintenanceCount={maintenance.loading || maintenance.error ? null : maintenance.rows.length} />}
        {bagian === 'perlengkapan' && !canAdvance &&
          <p className="hk-v2-empty">Modul perlengkapan hanya tersedia bagi petugas berwenang.</p>}
        {bagian === 'perawatan' && <section className="hk-v2-section">
          <p className="hk-v2-empty">Perawatan Berkala sekarang berada di menu Tugas.</p>
          <Link to="/housekeeping" search={{bagian:'checklist'}} className="hk-v3-legacy-link">
            Buka Tugas Housekeeping <ChevronRight aria-hidden="true" />
          </Link>
        </section>}
      </div>

      {selectedSummaryStatus && <div className="hk-v2-status-backdrop"
        onMouseDown={event => {
          if (event.target === event.currentTarget) setSelectedSummaryStatus(null);
        }}>
        <section className="hk-v2-status-sheet" role="dialog" aria-modal="true"
          aria-labelledby="hk-v2-status-heading">
          <div className="hk-v2-sheet-grip" aria-hidden="true" />
          <header className="hk-v2-status-head">
            <div><h2 id="hk-v2-status-heading">{statusLabel[selectedSummaryStatus]}</h2>
              <p>{statusRooms.length} kamar</p></div>
            <button type="button" ref={statusDialogCloseRef} aria-label="Tutup daftar kamar"
              onClick={() => setSelectedSummaryStatus(null)}><X aria-hidden="true" /></button>
          </header>
          <div className="hk-v2-status-list">
            {statusRooms.length ? statusRooms.map(room => (
              <button type="button" key={room.id} className="hk-v2-status-room"
                aria-label={`Buka detail Kamar ${room.room_number}`}
                onClick={() => openRoom(room.id)}>
                <span className="hk-v2-number">{room.room_number}</span>
                <span className="hk-v2-status-room-label">
                  <strong>Kamar {room.room_number}</strong>
                  <small>{getType(room)}</small>
                </span>
                <ChevronRight aria-hidden="true" />
              </button>
            )) : <p className="hk-v2-empty">Tidak ada kamar {statusLabel[selectedSummaryStatus]?.toLowerCase() ?? 'pada status ini'}.</p>}
          </div>
        </section>
      </div>}

      {selectedRoom && <div className="hk-v2-sheet-backdrop"
        onMouseDown={(event) => { if (event.target === event.currentTarget && !processingId) setSelectedRoomId(null); }}>
        <section role="dialog" aria-modal="true" aria-label={'Detail Kamar ' + selectedRoom.room_number}
          className="hk-v2-sheet">
          <div className="hk-v2-sheet-grip" aria-hidden="true" />
          <div className="hk-v2-sheet-head">
            <span className="hk-v2-number">{selectedRoom.room_number}</span>
            <div><h2>Kamar {selectedRoom.room_number}</h2><p>{getType(selectedRoom)}</p></div>
            <button type="button" aria-label="Tutup detail" disabled={Boolean(processingId)}
              onClick={() => setSelectedRoomId(null)}><X /></button>
          </div>
          <div className="hk-v2-sheet-content">
            <div className="hk-v2-sheet-facts">
              <div><span>Status Kamar</span><strong className="hk-v2-state" data-state={selectedRoom.status}>{statusLabel[selectedRoom.status] ?? 'Status lain'}</strong></div>
              <div><span>Petugas Terakhir</span><strong>{roomHistory(selectedRoom.id)[0]?.performed_by_name ?? '—'}</strong></div>
              <div><span>Terakhir Diperbarui</span><strong>{todayWib(roomHistory(selectedRoom.id)[0]?.created_at ?? selectedRoom.updated_at)} WIB</strong></div>
            </div>
            <div className="hk-v3-linen-detail" aria-label="Informasi Sprei Kamar">
              <div className="hk-v3-linen-detail-title"><ClipboardCheck aria-hidden="true" />
                <strong>Informasi Sprei</strong></div>
              <div><span>Terakhir Ganti Sprei</span>
                <strong>{lastLinenChange ? todayWib(lastLinenChange.performed_at) + ' WIB'
                  : 'Belum ada riwayat penggantian'}</strong></div>
              <div><span>Pemeriksaan Terakhir</span>
                <strong>{lastLinenCheck
                  ? (lastLinenCheck.choice === 'changed' ? 'Ganti Sprei' : 'Masih Bersih')
                    + ' · ' + todayWib(lastLinenCheck.inspected_at) + ' WIB'
                  : 'Belum tercatat'}</strong></div>
              {selectedRoom.status === 'cleaning' && <p>
                Pemeriksaan sprei 72 jam merupakan tahap pertama sebelum tujuh Checklist Kamar.</p>}
            </div>
            {housekeepingShortageNote(latestChecklist.get(selectedRoom.id)) && <p className="hk-v2-shortage">
              <TriangleAlert aria-hidden="true" /> {housekeepingShortageNote(latestChecklist.get(selectedRoom.id))}
            </p>}
            {message && <p role="status" className="hk-v2-sheet-message">{message}</p>}
            {selectedRoom.status === 'dirty' && canAdvance &&
              <Button className="hk-v2-primary" disabled={Boolean(processingId)}
                onClick={() => void startCleaning(selectedRoom)}><Brush aria-hidden="true" />
                {processingId ? 'Memproses…' : 'Mulai Bersihkan'}</Button>}
            {selectedRoom.status === 'cleaning' && canAdvance &&
              <Button className="hk-v2-primary" disabled={Boolean(processingId)}
                onClick={() => { setChecklistRoomId(selectedRoom.id); setSelectedRoomId(null); }}>
                <ClipboardCheck aria-hidden="true" />Buka Checklist · Sprei + 7 Item</Button>}
            {['dirty', 'cleaning'].includes(selectedRoom.status) && canOverride &&
              <Button variant="outline" disabled={Boolean(processingId)}
                onClick={() => void overrideReady(selectedRoom)}>Jadikan Siap (Owner/Supervisor)</Button>}
            <Button variant="outline" className="hk-v2-secondary" onClick={() => setRoomHistoryOpen(!roomHistoryOpen)}>
              <History aria-hidden="true" />{roomHistoryOpen ? 'Tutup Riwayat Kamar' : 'Lihat Riwayat Kamar'}</Button>
            {roomHistoryOpen && <div className="hk-v2-sheet-history">
              <p className="hk-v3-linen-history-heading">Pemeriksaan Sprei</p>
              {linenRoomChecks(selectedRoom.id).length === 0 ?
                <p>Belum ada pemeriksaan sprei tercatat.</p> :
                linenRoomChecks(selectedRoom.id).slice(0,10).map(item => <article key={item.id}>
                  <strong>{item.choice === 'changed' ? 'Ganti Sprei' : 'Masih Bersih'}</strong>
                  <p>{item.performed_by_name} · {todayWib(item.inspected_at)} WIB
                    {item.result === 'needs_action' ? ' · Perlu tindakan' : ''}</p>
                </article>)}
              <p className="hk-v3-linen-history-heading">Pembersihan Kamar</p>
              {roomHistory(selectedRoom.id).length === 0 ? <p>Belum ada riwayat kebersihan.</p> :
                roomHistory(selectedRoom.id).slice(0,15).map(row => <article key={row.id}>
                  <strong>{row.action === 'start_cleaning' ? 'Mulai Dibersihkan' :
                    row.action === 'finish_cleaning' ? 'Selesai Dibersihkan' : 'Override Siap'}</strong>
                  <p>{row.performed_by_name} · {todayWib(row.created_at)} WIB</p>
                  {row.note && <p>{row.note}</p>}
                </article>)}
            </div>}
          </div>
        </section>
      </div>}

      {checklistRoom && <ChecklistHousekeeping
        roomId={checklistRoom.id}
        roomNumber={checklistRoom.room_number}
        roomTypeName={getType(checklistRoom)}
        onClose={() => setChecklistRoomId(null)}
        onSaved={async result => { await savedChecklist(checklistRoom, result); }}
      />}

      {completion && <div className="hk-v2-completion-backdrop">
        <section className="hk-v2-completion" role="dialog" aria-modal="true" aria-label="Hasil pemeriksaan akhir">
          {completion.status === 'ready' && completion.checkedResult === 'passed'
            ? <CheckCircle2 className="hk-v2-completion-ok" aria-hidden="true" />
            : <TriangleAlert className="hk-v2-completion-warning" aria-hidden="true" />}
          <h2>{completion.status === 'ready' && completion.checkedResult === 'passed'
            ? 'Pembersihan Selesai' : 'Pemeriksaan Tersimpan'}</h2>
          <p>Kamar {completion.roomNumber}</p>
          <p>{completion.status === 'ready' && completion.checkedResult === 'passed'
            ? 'Checklist selesai dan server mengonfirmasi kamar SIAP.'
            : 'Status kamar saat ini: ' + (statusLabel[completion.status] ?? completion.status) +
              '. Periksa tindak lanjut atau riwayat bila diperlukan.'}</p>
          <Button className="hk-v2-primary" onClick={() => setCompletion(null)}>Kembali ke Tugas</Button>
        </section>
      </div>}
    </Kerangka>
  );
}
