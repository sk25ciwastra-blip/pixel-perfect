import { usePremiumConfirmation } from '@/components/premium-confirmation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock3, Layers, LockKeyhole, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { rpc, useTable } from '@/lib/data-live';
import { supabase } from '@/integrations/supabase/client';
import { canMarkLinenClean, linenDeadline, type LinenChoice, type LinenReading } from '@/lib/housekeeping-linen-policy';

type ChecklistKey =
  | 'towel_ok'
  | 'mineral_water_ok'
  | 'tissue_ok'
  | 'ashtray_ok'
  | 'tv_remote_ok'
  | 'fan_ok'
  | 'exhaust_fan_ok';

type ChecklistState = Record<ChecklistKey, boolean | null>;
type ReasonState = Record<ChecklistKey, string>;

// Only an ABSENT server function authorizes the temporary strict fallback.
const isLinenRpcMissing = (message: string) =>
  /PGRST202|could not find the function|function.*does not exist|schema cache/i.test(message);

const items: Array<{ key: ChecklistKey; label: string }> = [
  { key: 'towel_ok', label: 'Handuk: 2 buah' },
  { key: 'mineral_water_ok', label: 'Air mineral: 2 botol' },
  { key: 'tissue_ok', label: 'Tisu: tersedia' },
  { key: 'ashtray_ok', label: 'Asbak: tersedia' },
  { key: 'tv_remote_ok', label: 'TV + Remot: normal' },
  { key: 'fan_ok', label: 'Kipas Angin: normal' },
  { key: 'exhaust_fan_ok', label: 'Exhaust Fan: normal' },
];

export function ChecklistHousekeeping({
  roomId,
  roomNumber,
  roomTypeName,
  onClose,
  onSaved,
}: {
  roomId: string;
  roomNumber: string;
  roomTypeName?: string;
  onClose: () => void;
  onSaved: (result: 'passed' | 'needs_action') => Promise<void>;
}) {
  const askConfirmation = usePremiumConfirmation();
  const maintenance = useTable('housekeeping_maintenance');
  const [linenReading, setLinenReading] = useState<LinenReading | null>(null);
  const [linenChoice, setLinenChoice] = useState<LinenChoice | null>(null);
  const [linenError, setLinenError] = useState('');
  const [legacyFallback, setLegacyFallback] = useState(false);
  const [linenLoading, setLinenLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const refreshLinen = useCallback(async () => {
    try {
      const {data,error} = await rpc('hk_linen_status', {_room_id:roomId});
      if (error || !data || typeof data !== 'object' || !('server_now' in data))
        throw new Error(error?.message ?? 'Data sprei belum tersedia dari server.');
      setLegacyFallback(false);
      setLinenReading(data as LinenReading);
      const serverTimestamp = Date.parse(String(data.server_now));
      if (Number.isFinite(serverTimestamp))
        setServerClockOffsetMs(serverTimestamp - Date.now());
      setLinenError('');
      setNowMs(Date.now());
    } catch (error) {
      const missing = error instanceof Error && isLinenRpcMissing(error.message);
      setLegacyFallback(missing);
      setLinenChoice(null);
      setLinenError(missing
        ? 'Server pemeriksaan sprei 72 jam belum aktif. Mode operasional sementara: ganti sprei baru secara fisik, lalu selesaikan seluruh 7 Checklist Kamar. Opsi Masih Bersih tetap dikunci.'
        : 'Riwayat sprei belum bisa diverifikasi. Penyimpanan ditahan hingga koneksi dapat diperiksa.');
      setLinenReading(null);
    } finally { setLinenLoading(false); }
  }, [roomId]);
  useEffect(() => { void refreshLinen(); }, [refreshLinen]);
  useEffect(() => {
    const sync = () => setNowMs(Date.now());
    const id = window.setInterval(sync, 30_000);
    window.addEventListener('focus',sync);
    document.addEventListener('visibilitychange',sync);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus',sync);
      document.removeEventListener('visibilitychange',sync);
    };
  }, []);
  const canStillClean = Boolean(linenReading &&
    canMarkLinenClean(linenReading.last_changed_at, nowMs + serverClockOffsetMs));
  // Legacy maintenance is an existing server-audited source, not an inferred
  // or reconstructed 72h inspection history.
  const legacyLastLinenChange = legacyFallback ? maintenance.rows
    .filter(row => row.room_id === roomId && row.work_type === 'linen')
    .sort((a,b)=>b.performed_at.localeCompare(a.performed_at))[0] : undefined;
  const lastChangeDisplay = (date: string | null | undefined) => date
    ? new Date(date).toLocaleString('id-ID', {timeZone:'Asia/Jakarta',day:'2-digit',
      month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})+' WIB' : 'Belum tercatat';
  const checklistId = useRef(crypto.randomUUID());
  const [checks, setChecks] = useState<ChecklistState>({
    towel_ok: null,
    mineral_water_ok: null,
    tissue_ok: null,
    ashtray_ok: null,
    tv_remote_ok: null,
    fan_ok: null,
    exhaust_fan_ok: null,
  });
  const [reasons, setReasons] = useState<ReasonState>({
    towel_ok: '',
    mineral_water_ok: '',
    tissue_ok: '',
    ashtray_ok: '',
    tv_remote_ok: '',
    fan_ok: '',
    exhaust_fan_ok: '',
  });
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const committed = useRef<'passed' | 'needs_action' | null>(null);
  const [saved, setSaved] = useState(false);
  const [uncertain, setUncertain] = useState(false);

  const answeredCount = Object.values(checks).filter(value => value !== null).length;
  const missingReason = items.some(item => checks[item.key] === false && !reasons[item.key].trim());
  const allChecksPassed = items.every(item => checks[item.key] === true);
  const canSave = Boolean(legacyFallback
    ? linenChoice === 'changed' && allChecksPassed
    : linenReading && linenChoice && (linenChoice !== 'still_clean' || canStillClean)) &&
    answeredCount === items.length && !missingReason;
  const [retryNeedsCheck, setRetryNeedsCheck] = useState(false);
  async function attemptClose() {
    if (saving) return;
    if (!saved && (uncertain || answeredCount > 0 || linenChoice !== null) &&
        (await askConfirmation({ title: 'Keluar dari Checklist?', description: uncertain
          ? 'Penyimpanan belum dapat dipastikan. Keluar dapat menyulitkan pemeriksaan hasil. Yakin keluar?'
          : 'Pemeriksaan belum disimpan. Yakin ingin keluar?', cancelLabel: 'Lanjutkan', confirmLabel: 'Ya, Keluar', danger: true })) === null) return;
    onClose();
  }

  const superiorBToilet =
    roomTypeName === 'Superior B' && ['02', '03', '04'].includes(roomNumber)
      ? `Toilet Superior B · ${roomNumber}`
      : null;

  const lastSuperiorBToilet = superiorBToilet
    ? maintenance.rows
        .filter(
          (item) =>
            item.work_type === 'toilet' &&
            item.location_code === superiorBToilet,
        )
        .sort(
          (a, b) =>
            new Date(b.performed_at).getTime() -
            new Date(a.performed_at).getTime(),
        )[0]
    : undefined;


  // A retry first checks the exact UUID. A network timeout is not a license
  // to create a fresh linen record or falsely show a completed room.
  const verifySaved = useCallback(async () => {
    const { data, error } = await rpc('hk_linen_inspection_status',
      {_inspection_id: checklistId.current});
    if (error) throw new Error(error.message);
    if (!data) return null;
    if (data.room_id !== roomId || data.choice !== linenChoice ||
      (data.result !== 'passed' && data.result !== 'needs_action'))
      throw new Error('Pencatatan berbeda dengan tindakan yang dikirim.');
    return data.result as 'passed' | 'needs_action';
  }, [roomId, linenChoice]);

  // Emergency compatibility path for existing LIVE servers where the new
  // 72h RPC is missing. It is intentionally stricter: ONLY physical linen
  // replacement + seven PASSED checks may mark a room READY.
  // The legacy complete RPC does not keep a needs_action room CLEANING, so
  // do not submit negative answers through this path.
  async function readLegacyChecklist() {
    const {data,error} = await supabase.from('housekeeping_checklists')
      .select('id,room_id,result').eq('id',checklistId.current).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    if (data.room_id !== roomId || data.result !== 'passed')
      throw new Error('Hasil Checklist server tidak sesuai; kamar perlu diperiksa ulang.');
    return 'passed' as const;
  }
  async function readLegacyReplacement() {
    const {data,error} = await supabase.from('housekeeping_maintenance')
      .select('id,room_id,work_type,location_code')
      .eq('id',checklistId.current).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return false;
    if (data.room_id !== roomId || data.work_type !== 'linen' ||
        data.location_code !== roomNumber)
      throw new Error('ID pencatatan penggantian telah dipakai untuk tindakan berbeda.');
    return true;
  }
  async function saveLegacyFallback() {
    if (inFlight.current) return;
    setMessage('');
    if (linenChoice !== 'changed' || !allChecksPassed || !canSave) {
      if (!committed.current && !uncertain) {
        setMessage('Mode sementara mewajibkan Ganti Sprei dan 7 Checklist semuanya sesuai (✔).');
        return;
      }
    }
    inFlight.current = true;
    setSaving(true);
    try {
      if (!committed.current) {
        const alreadySaved = await readLegacyChecklist();
        if (alreadySaved) {
          committed.current = alreadySaved;
        } else {
          const recorded = await readLegacyReplacement();
          if (!recorded) {
            const {data:room, error:roomError} = await supabase.from('rooms')
              .select('status').eq('id',roomId).single();
            if (roomError || room?.status !== 'cleaning')
              throw new Error('Status kamar bukan Sedang Dibersihkan. Muat ulang sebelum mencatat sprei.');
            if ((await askConfirmation({ title: 'Konfirmasi Ganti Sprei', description: 'Sprei Kamar ' + roomNumber +
              ' BENAR-BENAR SUDAH DIGANTI secara fisik? Tindakan ini akan dicatat atas nama petugas.', confirmLabel: 'Ya, Sudah Diganti' })) === null) return;
            const {data: currentRoom, error: currentRoomError} = await supabase.from('rooms').select('status').eq('id',roomId).single();
            if (currentRoomError || currentRoom?.status !== 'cleaning') throw new Error('Status kamar bukan Sedang Dibersihkan. Muat ulang sebelum mencatat sprei.');
            setUncertain(true);
            const {error} = await rpc('record_housekeeping_maintenance', {
              _maintenance_id:checklistId.current,
              _work_type:'linen',
              _room_id:roomId,
              _location_code:roomNumber,
              _performed_by:null,
              _note:'Penggantian sprei melalui Checklist Kamar — mode kompatibilitas server',
            });
            if (error && !(await readLegacyReplacement())) throw new Error(error.message);
          }
          if (!(await readLegacyReplacement()))
            throw new Error('Catatan Ganti Sprei belum terverifikasi pada server.');
          const {error} = await rpc('complete_housekeeping_checklist', {
            _room_id:roomId,
            _checklist_id:checklistId.current,
            _towel_ok:true,_mineral_water_ok:true,_tissue_ok:true,_ashtray_ok:true,
            _tv_remote_ok:true,_fan_ok:true,_exhaust_fan_ok:true,
            _issue_note:'{}',
          });
          if (error && !(await readLegacyChecklist())) throw new Error(error.message);
          const verified = await readLegacyChecklist();
          if (verified !== 'passed') throw new Error('Checklist belum dapat diverifikasi di server.');
          committed.current = verified;
        }
      }
      setSaved(true);
      setUncertain(false);
      try {
        await onSaved('passed');
      } catch {
        setMessage('Catatan sudah tersimpan. Status kamar belum berhasil dimuat; periksa ulang.');
        return;
      }
      onClose();
    } catch (error) {
      setUncertain(true);
      setMessage((error instanceof Error ? error.message : 'Koneksi terganggu.') +
        ' Hasil belum dipastikan. Tekan Periksa Hasil untuk mengecek server dengan ID yang sama.');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  async function save() {
    if (inFlight.current) return;
    setMessage('');
    if (!linenChoice || !linenReading) {
      setMessage('Periksa kondisi sprei terlebih dahulu.');
      return;
    }
    if (linenChoice === 'still_clean' && !canStillClean && !uncertain && !committed.current) {
      setMessage('Sprei sudah mencapai 72 jam. Pilih Ganti Sprei.');
      return;
    }
    if (!committed.current && !canSave && !uncertain) {
      setMessage('Lengkapi tujuh checklist dan alasan setiap item bermasalah.');
      return;
    }
    inFlight.current = true;
    setSaving(true);
    try {
      if (!committed.current) {
        if (uncertain || retryNeedsCheck) {
          // Can recover a server-side commit without submitting again.
          const verified = await verifySaved();
          if (verified) {
            committed.current = verified;
            setSaved(true);setUncertain(false);setRetryNeedsCheck(false);
          } else {
            setRetryNeedsCheck(false);
          }
        }
        if (!committed.current) {
          setUncertain(true);
          const { error } = await rpc('complete_housekeeping_checklist_with_linen', {
            _room_id: roomId,
            _checklist_id: checklistId.current,
            _linen_choice: linenChoice,
            _towel_ok: checks.towel_ok as boolean,
            _mineral_water_ok: checks.mineral_water_ok as boolean,
            _tissue_ok: checks.tissue_ok as boolean,
            _ashtray_ok: checks.ashtray_ok as boolean,
            _tv_remote_ok: checks.tv_remote_ok as boolean,
            _fan_ok: checks.fan_ok as boolean,
            _exhaust_fan_ok: checks.exhaust_fan_ok as boolean,
            _issue_note: JSON.stringify(Object.fromEntries(
              items.map(item => [item.key.replace(/_ok$/, ''), reasons[item.key].trim()]),
            )),
          });
          if (error) {
            const definitelyRejected = /72 jam|riwayat belum|wajib|tidak sedang dibersihkan|akses ditolak|format alasan|id pemeriksaan/i.test(error.message);
            if (definitelyRejected) {
              setUncertain(false);
              void refreshLinen();
            } else {
              setRetryNeedsCheck(true);
            }
            setMessage(error.message);
            return;
          }
          const result = await verifySaved();
          if (!result) throw new Error('Penyimpanan belum bisa diverifikasi.');
          committed.current = result;
          setSaved(true);setUncertain(false);setRetryNeedsCheck(false);
        }
      }
      try {
        await onSaved(committed.current);
      } catch {
        setMessage('Pemeriksaan tersimpan. Status kamar belum berhasil dimuat; periksa ulang.');
        return;
      }
      onClose();
    } catch {
      setRetryNeedsCheck(true);
      setUncertain(true);
      setMessage('Hasil penyimpanan belum pasti. Pilih Periksa Hasil, jangan mengulangi dengan ID baru.');
    } finally {
      inFlight.current=false;
      setSaving(false);
    }
  }

  return (
    <div className="hk-v2-checklist fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/75 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Checklist akhir Kamar ${roomNumber}`}
        className="hk-v2-checklist-panel max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl bg-background p-5 shadow-lembut"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Checklist akhir
            </p>
            <h2 className="text-lg font-bold">Kamar {roomNumber}</h2>
          </div>
          <Button type="button" variant="ghost" size="icon" disabled={saving} onClick={attemptClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <section className="hk-v3-linen-check" aria-label="Tahap 1 pemeriksaan sprei">
          <div className="hk-v3-linen-heading"><Layers aria-hidden="true" />
            <div><h3>1. Pemeriksaan Sprei</h3><p>Wajib diperiksa sebelum Checklist Kamar</p></div>
          </div>
          <div className="hk-v3-linen-info">
            <div><span>Terakhir Ganti Sprei</span>
              <strong>{linenLoading ? 'Memuat riwayat…' :
        lastChangeDisplay(legacyFallback ? legacyLastLinenChange?.performed_at : linenReading?.last_changed_at)}</strong></div>
            <div><span>Petugas Penggantian</span>
              <strong>{(legacyFallback ? legacyLastLinenChange?.performed_by_name : linenReading?.last_changed_by) ?? '—'}</strong></div>
            <div><span>Batas Maksimal 72 Jam</span>
              <strong>{linenReading?.last_changed_at
                ? lastChangeDisplay(linenReading.deadline ?? linenDeadline(linenReading.last_changed_at))
                : legacyFallback ? 'Mode sementara: wajib ganti' : 'Wajib ganti sprei'}</strong></div>
          </div>
          {linenError && <p className="hk-v3-linen-warning" role="alert">{linenError}</p>}
          {!linenLoading && linenReading && !canStillClean &&
            <p className="hk-v3-linen-warning"><LockKeyhole aria-hidden="true"/>
              Sudah mencapai 72 jam atau belum ada riwayat. Wajib Ganti Sprei.</p>}
          <div className="hk-v3-linen-choices" role="group" aria-label="Keputusan pemeriksaan sprei">
            <button type="button" aria-pressed={linenChoice==='still_clean'}
              disabled={saving || saved || uncertain || linenLoading || legacyFallback || !linenReading || !canStillClean}
              onClick={()=>setLinenChoice('still_clean')}>
              {canStillClean ? <CheckCircle2 aria-hidden="true"/> : <LockKeyhole aria-hidden="true"/>}
              <strong>Masih Bersih</strong>
              <small>{canStillClean ? 'Tidak mengubah tanggal ganti' : 'Terkunci'}</small>
            </button>
            <button type="button" aria-pressed={linenChoice==='changed'}
              disabled={saving || saved || uncertain || linenLoading || (!linenReading && !legacyFallback)}
              onClick={()=>setLinenChoice('changed')}>
              <Layers aria-hidden="true"/>
              <strong>Ganti Sprei</strong><small>Catat penggantian saat Simpan</small>
            </button>
          </div>
          {legacyFallback && <p className="hk-v3-linen-warning" role="status">
            Mode sementara hanya mengizinkan Ganti Sprei dan tujuh pemeriksaan ✔.
            Kamar bermasalah tetap perlu diperbaiki sebelum disimpan.
          </p>}
          <p className="hk-v3-linen-hint">Pilih sesuai pemeriksaan fisik. Sprei kotor, basah, berbau,
            atau rusak harus diganti meskipun belum 72 jam.</p>
        </section>
        {linenChoice && <div className="hk-v3-linen-stage2"><h3>2. Checklist Kamar</h3>
          <p>Tujuh pemeriksaan resmi setelah pengecekan sprei.</p></div>}
        {linenChoice && <div className="hk-v2-checklist-progress" aria-label="Progres pemeriksaan">
          <div><span>Progres Pemeriksaan</span><span>{answeredCount}/{items.length} dijawab</span></div>
          <div className="hk-v2-checklist-progress-track"><div style={{ width: Math.round(answeredCount / items.length * 100) + '%' }} /></div>
        </div>}
        <div className="space-y-3">
          {linenChoice && items.map((item) => (
            <div
              key={item.key}
              className="hk-v2-checklist-item space-y-2"
            >
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5">
                <span className="text-sm">{item.label}</span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    disabled={saving || saved || uncertain}
                    size="sm"
                    variant={checks[item.key] === true ? 'default' : 'outline'}
                    className="hk-v2-checklist-answer"
                    aria-label={`${item.label} sesuai`}
                    onClick={() => {
                      setChecks((current) => ({
                        ...current,
                        [item.key]: true,
                      }));
                      setReasons((current) => ({
                        ...current,
                        [item.key]: '',
                      }));
                    }}
                  >
                    ✔
                  </Button>
                  <Button
                    type="button"
                    disabled={saving || saved || uncertain}
                    size="sm"
                    variant={checks[item.key] === false ? 'destructive' : 'outline'}
                    className="hk-v2-checklist-answer"
                    aria-label={`${item.label} bermasalah`}
                    onClick={() =>
                      setChecks((current) => ({
                        ...current,
                        [item.key]: false,
                      }))
                    }
                  >
                    ✕
                  </Button>
                </div>
              </div>
              {checks[item.key] === false && (
                <label className="block text-sm">
                  Alasan {item.label}
                  <input
                    required
                    disabled={saving || saved || uncertain}
                    value={reasons[item.key]}
                    onChange={(event) =>
                      setReasons((current) => ({
                        ...current,
                        [item.key]: event.target.value,
                      }))
                    }
                    className="mt-1 h-10 w-full rounded-xl border border-input bg-background px-3"
                    placeholder="Wajib diisi"
                  />
                </label>
              )}
            </div>
          ))}

          {superiorBToilet && (
            <div className="rounded-xl bg-secondary px-3 py-2 text-xs">
              <p className="font-semibold">Riwayat toilet Superior B</p>
              <p>
                {lastSuperiorBToilet
                  ? `${lastSuperiorBToilet.performed_by_name} · ${new Date(lastSuperiorBToilet.performed_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}`
                  : 'Belum ada riwayat perawatan.'}
              </p>
            </div>
          )}

          {message && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}

          <div className="hk-v2-checklist-footer">
            {!canSave && !committed.current && <span className="sr-only">Lengkapi tujuh jawaban dan setiap alasan kendala sebelum menyimpan.</span>}
            <Button type="button" variant="outline" disabled={saving} onClick={attemptClose}>
              Batal
            </Button>
            <Button type="button" disabled={saving || ((!canSave && !committed.current) && !uncertain)}
              onClick={() => void (legacyFallback ? saveLegacyFallback() : save())}>
              {saving ? 'Memproses…' : uncertain ? 'Periksa Hasil'
                : saved ? 'Muat ulang status' : 'Simpan Hasil Pemeriksaan'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
