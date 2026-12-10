import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronRight, Clock3, Fan, Info, Layers, ShieldAlert, Wrench, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { rpc, useTable } from '@/lib/data-live';
import { useWibCalendarDate } from '@/lib/use-wib-calendar-date';
import {
  deriveMaintenanceTasks, maintenanceNames,
  type MaintenanceTask, type MaintenanceKind, type MaintenanceTransaction,
} from '@/lib/housekeeping-maintenance-tasks';

const displayDate = (value: string) => new Date(value).toLocaleString('id-ID', {
  timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit',
}) + ' WIB';
const reasonLabel: Record<MaintenanceTask['reason'],string> = {
  checkout: 'Wajib setelah Check-out',
  stay: 'Melewati 72 jam selama menginap',
  scheduled: 'Jatuh Tempo',
  early: 'Perlu dibersihkan lebih awal',
};
const icons = { linen: Layers, fan: Fan, toilet: Wrench };

export function PerawatanBerkala({
  readOnly = false, mode = 'tasks', canAssign = false, mustAssign = false,
}: { readOnly?: boolean; mode?: 'tasks' | 'history'; canAssign?: boolean; mustAssign?: boolean }) {
  const todayWib = useWibCalendarDate();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const sync = () => setNowMs(Date.now());
    const interval = window.setInterval(sync, 60_000);
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  const maintenance = useTable('housekeeping_maintenance');
  const rooms = useTable('rooms');
  const roomTypes = useTable('room_types');
  // HK role must NOT query guest/financial transaction rows directly.
  // Dedicated read-only RPC returns only room / stay / checkout timestamps.
  const [checkoutEvents, setCheckoutEvents] = useState<MaintenanceTransaction[]>([]);
  const [contextError, setContextError] = useState(false);
  useEffect(() => {
    let active = true;
    void rpc('hk_maintenance_transaction_events').then(({data,error}) => {
      if (!active) return;
      if (error || !Array.isArray(data)) {
        setContextError(true); setCheckoutEvents([]); return;
      }
      setContextError(false);
      setCheckoutEvents(data.filter(item =>
        typeof item.room_id === 'string' &&
        (item.status === 'check_in' || item.status === 'check_out'))
        .map(item => ({room_id:item.room_id,status:item.status,
          started_at:item.started_at ?? null,checked_out_at:item.checked_out_at ?? null})));
    }).catch(() => {
      if (active) { setContextError(true); setCheckoutEvents([]); }
    });
    return () => { active = false; };
  }, [rooms.rows]);
  const issues = useTable('hk_issue_reports');
  const employees = useTable('employees', canAssign);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [performedBy, setPerformedBy] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [completed, setCompleted] = useState<{ task: string; location: string; performer: string; at: string } | null>(null);
  const [historyKind, setHistoryKind] = useState<'all' | MaintenanceKind>('all');
  const [uncertain, setUncertain] = useState(false);
  const pending = useRef<{key: string; id: string} | null>(null);
  const locked = useRef(false);

  const typeNames = useMemo(() => Object.fromEntries(roomTypes.rows.map(item => [item.id, item.name])),
    [roomTypes.rows]);
  const tasks = useMemo(() => deriveMaintenanceTasks({
    rooms: rooms.rows,
    roomTypeNames: typeNames,
    maintenance: maintenance.rows,
    transactions: checkoutEvents,
    issues: issues.rows,
    todayWib, nowMs,
  }), [rooms.rows, typeNames, maintenance.rows, checkoutEvents, issues.rows, todayWib, nowMs]);
  const task = tasks.find(item => item.key === selectedKey);
  const loadFailed = Boolean(rooms.error || maintenance.error || roomTypes.error);
  const loading = rooms.loading || maintenance.loading || roomTypes.loading;

  function open(task: MaintenanceTask) {
    if (busy) return;
    pending.current = null;
    setUncertain(false);
    setNote('');
    setPerformedBy('');
    setMessage('');
    setSelectedKey(task.key);
  }
  function close() {
    if (busy) return;
    if (uncertain) { setMessage('Pencatatan belum dapat dipastikan. Verifikasi dahulu melalui Periksa & Lanjutkan.'); return; }
    setSelectedKey(null);
    setMessage('');
    setUncertain(false);
    pending.current = null;
  }
  async function verifySaved(id: string) {
    const { data, error } = await supabase.from('housekeeping_maintenance')
      .select('id,location_code,work_type,performed_by_name,performed_at')
      .eq('id', id).maybeSingle();
    if (error) throw error;
    return data;
  }
  async function save() {
    if (!task || task.blocked || readOnly || locked.current || loadFailed || loading) return;
    if (mustAssign && !performedBy) { setMessage('Supervisor wajib memilih petugas Housekeeping pelaksana.'); return; }
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      const previous = pending.current;
      if (previous && previous.key !== task.key) {
        setMessage('Ada permintaan sebelumnya yang perlu diverifikasi terlebih dahulu.');
        return;
      }
      const id = previous?.id ?? crypto.randomUUID();
      pending.current = { key: task.key, id };
      // Retrying the SAME id after an uncertain response avoids duplicate submissions.
      if (uncertain) {
        const existing = await verifySaved(id);
        if (existing) {
          await maintenance.refresh({ throwOnError: true });
          setCompleted({ task: maintenanceNames[task.workType],
            location: task.label, performer: existing.performed_by_name, at: displayDate(existing.performed_at) });
          setSelectedKey(null);
          pending.current = null; setUncertain(false);
          return;
        }
      }
      const { error } = await rpc('record_housekeeping_maintenance', {
        _maintenance_id: id, _work_type: task.workType,
        _room_id: task.roomId, _location_code: task.locationCode,
        ...(canAssign && performedBy ? { _performed_by: performedBy } : {}),
        _note: note.trim(),
      });
      if (error) {
        setUncertain(false);
        pending.current = null;
        setMessage(error.message);
        return;
      }
      const saved = await verifySaved(id);
      if (!saved) throw new Error('Pencatatan belum dapat diverifikasi.');
      await maintenance.refresh({ throwOnError: true });
      setCompleted({ task: maintenanceNames[task.workType], location: task.label,
        performer: saved.performed_by_name, at: displayDate(saved.performed_at) });
      setSelectedKey(null);
      pending.current = null; setUncertain(false);
    } catch {
      setUncertain(true);
      setMessage('Status pencatatan belum pasti. Gunakan Periksa & Lanjutkan; jangan kirim pekerjaan baru.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  if (mode === 'history') {
    const sorted = [...maintenance.rows]
      .sort((a,b) => b.performed_at.localeCompare(a.performed_at))
      .filter(item => historyKind === 'all' || item.work_type === historyKind);
    return <section className="hk-v3-maintenance hk-v3-history" aria-label="Riwayat perawatan berkala">
      <div className="hk-v3-history-filter" role="group" aria-label="Filter jenis perawatan">
        {([{key:'all',text:'Semua'}, {key:'linen',text:'Sprei'},
          {key:'fan',text:'Kipas'}, {key:'toilet',text:'Toilet'}] as const).map(option =>
          <button key={option.key} type="button" aria-pressed={historyKind===option.key}
            onClick={() => setHistoryKind(option.key)}>{option.text}</button>)}
      </div>
      {maintenance.error ? <p role="alert" className="hk-v2-empty">Riwayat perawatan gagal dimuat.</p> :
        maintenance.loading ? <p className="hk-v2-empty">Memuat riwayat perawatan…</p> :
        sorted.length === 0 ? <p className="hk-v2-empty">Belum ada riwayat perawatan.</p> :
        <div className="hk-v3-maintenance-list">{sorted.slice(0,100).map(item => {
          const kind = item.work_type as MaintenanceKind;
          const Icon = icons[kind] ?? Wrench;
          return <article key={item.id} className="hk-v3-maintenance-row">
            <span className="hk-v3-maintenance-icon"><Icon aria-hidden="true" /></span>
            <span className="hk-v3-maintenance-description">
              <strong>{maintenanceNames[kind] ?? item.work_type} · {item.room_id
                ? 'Kamar ' + (rooms.rows.find(room=>room.id===item.room_id)?.room_number ?? item.location_code)
                : item.location_code}</strong>
              <small>{item.performed_by_name} · {displayDate(item.performed_at)}</small>
              {item.note && <small>Catatan: {item.note}</small>}
            </span>
          </article>;
        })}</div>}
    </section>;
  }

  return <section className="hk-v3-maintenance" aria-label="Perawatan jatuh tempo">
    <div className="hk-v2-section-head">
      <div><h2>Perawatan Jatuh Tempo</h2><p>Satu pekerjaan, satu pencatatan. Jadwal dihitung dari data terbaru.</p></div>
    </div>
    {(contextError || issues.error) && <p role="status" className="hk-v3-maintenance-alert">
      <Info aria-hidden="true" />Data {contextError ? 'pergantian tamu' : 'laporan kendala'}
      belum lengkap. Verifikasi kewajiban sprei dengan Receptionist; jangan menganggap kamar bebas kewajiban.</p>}
    {loadFailed ? <p role="alert" className="hk-v2-empty">Daftar perawatan belum tersedia. Periksa koneksi lalu muat ulang.</p> :
      loading ? <p className="hk-v2-empty">Memuat tugas perawatan…</p> :
      tasks.length === 0 ? <p className="hk-v2-empty">Tidak ada perawatan yang jatuh tempo.</p> :
      <div className="hk-v3-maintenance-list">
        {tasks.map(item => {
          const Icon = icons[item.workType];
          return <button key={item.key} type="button" className="hk-v3-maintenance-row"
            onClick={() => open(item)} aria-label={'Detail '+item.label}>
            <span className="hk-v3-maintenance-icon"><Icon aria-hidden="true" /></span>
            <span className="hk-v3-maintenance-description">
              <strong>{item.label}</strong>
              <small>{item.blocked ? 'MENUNGGU AKSES · ' : ''}{reasonLabel[item.reason]}</small>
            </span>
            <ChevronRight aria-hidden="true" />
          </button>;
        })}
      </div>}
    {task && <div className="hk-v3-maintenance-backdrop"
      onMouseDown={event => {if(event.target===event.currentTarget) close();}}>
      <section role="dialog" aria-modal="true" aria-label={'Detail '+task.label}
        className="hk-v3-maintenance-sheet">
        <header className="hk-v3-maintenance-sheet-head">
          <div><h2>{maintenanceNames[task.workType]}</h2><p>{task.label.replace(maintenanceNames[task.workType]+' · ','')}</p></div>
          <button type="button" aria-label="Tutup detail perawatan" disabled={busy} onClick={close}><X /></button>
        </header>
        <div className="hk-v3-maintenance-sheet-body">
          <div className="hk-v3-maintenance-facts">
            <div><span>Alasan tugas</span><strong>{reasonLabel[task.reason]}</strong></div>
            <div><span>Jadwal</span><strong>{task.workType==='linen' && task.reason==='checkout'
              ? 'Setiap Check-out' : task.workType==='linen' && task.reason==='stay'
                ? 'Maksimal 72 jam' : 'Setiap '+task.intervalDays+' hari'}</strong></div>
            <div><span>Terakhir dikerjakan</span><strong>{task.last ? displayDate(task.last.performed_at) : 'Belum tercatat'}</strong></div>
            <div><span>Pelaksana terakhir</span><strong>{task.last?.performed_by_name ?? '—'}</strong></div>
          </div>
          {task.blocked && <p className="hk-v3-maintenance-alert"><ShieldAlert />
            Menunggu akses kamar. Perawatan tidak dapat dicatat selesai ketika kamar berstatus Terisi.
            Untuk layanan saat tamu menginap, diperlukan mekanisme izin akses yang diaudit.</p>}
          {task.workType==='linen' && task.reason==='checkout' &&
            <p className="hk-v3-maintenance-alert"><Info /> Penggantian sprei wajib dicatat setelah Check-out.
              Pengaman wajib di server sebelum kamar SIAP memerlukan aktivasi backend tersendiri.</p>}
          {!readOnly && !task.blocked && <>
            {canAssign && <label className="hk-v3-maintenance-field">Pelaksana
              <select value={performedBy} onChange={event=>setPerformedBy(event.target.value)}>
                <option value="">{mustAssign ? 'Pilih petugas Housekeeping' : 'Saya sendiri'}</option>
                {employees.rows.filter(item => item.active && item.position==='housekeeping')
                  .map(item=><option value={item.user_id} key={item.user_id}>{item.name}</option>)}
              </select></label>}
            <label className="hk-v3-maintenance-field">Catatan (opsional)
              <textarea rows={2} value={note} disabled={busy || uncertain} onChange={event=>setNote(event.target.value)}
                placeholder="Catat kondisi setelah pekerjaan dilakukan" /></label>
          </>}
          {message && <p role="alert" className="hk-v3-maintenance-alert"><Info />{message}</p>}
          {!readOnly && !task.blocked && <Button className="hk-v3-maintenance-save" disabled={busy || (mustAssign && !performedBy)}
            onClick={()=>void save()}><CheckCircle2 aria-hidden="true"/>
            {busy ? 'Memeriksa server…' : uncertain ? 'Periksa & Lanjutkan' : 'Catat Perawatan Selesai'}</Button>}
          {task.blocked && <Button variant="outline" className="hk-v3-maintenance-close" onClick={close}>Kembali ke Tugas</Button>}
        </div>
      </section>
    </div>}
    {completed && <div className="hk-v3-maintenance-backdrop">
      <section className="hk-v3-maintenance-completed" role="dialog" aria-modal="true" aria-label="Perawatan berhasil dicatat">
        <CheckCircle2 className="hk-v3-completed-icon" aria-hidden="true" />
        <h2>Perawatan Tercatat!</h2>
        <p>{completed.location}</p>
        <dl><div><dt>Pelaksana</dt><dd>{completed.performer}</dd></div>
          <div><dt>Waktu</dt><dd>{completed.at}</dd></div></dl>
        <Button className="hk-v3-maintenance-save" onClick={()=>setCompleted(null)}>Kembali ke Tugas</Button>
      </section>
    </div>}
  </section>;
}
