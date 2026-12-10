import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';

const route = readFileSync('src/routes/housekeeping.tsx', 'utf8');
const nav = readFileSync('src/components/housekeeping-mobile-nav.tsx', 'utf8');
const shell = readFileSync('src/components/kerangka.tsx', 'utf8');
const checklist = readFileSync('src/components/checklist-housekeeping.tsx', 'utf8');
const css = readFileSync('src/components/housekeeping-v2.css', 'utf8');

test('Housekeeping navigation is role-specific and replaces the shared mobile nav, not a second row', () => {
  expect(shell).toContain('posisiKode === "housekeeping" ? <HousekeepingMobileNav /> : <>');
  expect(nav).toContain('to="/housekeeping"');
  for (const key of ["'beranda'", "'status'", "'checklist'", "'riwayat'"]) {
    expect(nav).toContain(key);
  }
  expect(nav).toContain("search={{ bagian: 'perlengkapan' }}");
  expect(nav).not.toContain("search={{ bagian: 'perawatan' }}");
  expect(route).toContain("bagian === 'checklist' && <section");
  expect(route).toContain('<PerawatanBerkala mode="tasks"');
  expect(route).toContain('<PerawatanBerkala mode="history"');
  expect(nav).toContain('to="/pengaturan"');
  expect(nav).toContain("import '@/components/housekeeping-v2.css'");
});

test('Mobile Beranda shows four status counts and a single priority queue: no graphical or repeated status sections', () => {
  for (const label of ["'dirty'", "'cleaning'", "'ready'", "'occupied'"]) {
    expect(route).toContain(label);
  }
  expect(route).toContain("bagian === 'beranda'");
  expect(route).toContain('Pekerjaan Prioritas');
  expect(route).toContain('priorityRooms.slice(0, 3)');
  expect(route).not.toContain('GrafikReferensi');
  expect(route).not.toContain('PanelSelesaiReferensi');
  expect(route).not.toContain('RingkasanSelesai');
  expect(route).not.toContain('hk-summary-card');
  expect(route).not.toContain('Pilih Semua');
  expect(route).not.toContain('startSelected');
  expect(route).not.toContain('menu pintasan');
});

test('Each HK room action is backed by existing auditable RPC and role gates, not decorative buttons', () => {
  expect(route).toContain("supabase.rpc('advance_room_cleaning'");
  expect(route).toContain("supabase.rpc('override_room_ready'");
  expect(route).toContain("posisiKode === 'owner' || posisiKode === 'supervisor'");
  expect(route).toContain("selectedRoom.status === 'dirty' && canAdvance");
  expect(route).toContain("selectedRoom.status === 'cleaning' && canAdvance");
  expect(route).toContain("['dirty', 'cleaning'].includes(selectedRoom.status) && canOverride");
  expect(route).toContain("setChecklistRoomId(selectedRoom.id)");
  expect(route).toContain('Lihat Riwayat Kamar');
  expect(route).toContain('onClick={() => void startCleaning(selectedRoom)}');
  expect(route).not.toContain('Chat Supervisor');
  expect(route).not.toContain('Unggah Foto');
});

test('Saved checklist result is never displayed READY until the server confirms the actual room status', () => {
  expect(route).toContain("supabase.from('rooms').select('status')");
  expect(route).toContain("setCompletion({ roomNumber: room.room_number, status: data.status, checkedResult: result })");
  expect(route).toContain("completion.status === 'ready' && completion.checkedResult === 'passed'");
  expect(checklist).toContain("rpc('complete_housekeeping_checklist_with_linen'");
  expect(checklist).toContain('const checklistId = useRef(crypto.randomUUID())');
  expect(checklist).toContain('if (inFlight.current) return');
  expect(checklist).toContain('setUncertain(true)');
  expect(checklist).toContain('if (!committed.current)');
});

test('All seven original checklist items retained after the mandatory linen stage', () => {
  for (const key of ['towel_ok', 'mineral_water_ok', 'tissue_ok', 'ashtray_ok',
    'tv_remote_ok', 'fan_ok', 'exhaust_fan_ok']) {
    expect(checklist).toContain(key);
  }
  expect(checklist).toContain('Progres Pemeriksaan');
  expect(checklist).toContain('answeredCount');
  expect(checklist).toContain('missingReason');
  expect(checklist).toContain('hk-v2-checklist-footer');
  expect(checklist).toContain('Simpan Hasil Pemeriksaan');
  expect(checklist).toContain('Pemeriksaan belum disimpan');
  expect(css).toContain('position: sticky');
  expect(css).toContain('height: 100dvh');
  expect(css).toContain('prefers-reduced-motion');
});

test('HK and desktop share Tim & Akses premium tokens while mobile uses cards and actual bottom sheet', () => {
  const ta = readFileSync('src/components/tim-akses.css', 'utf8');
  for (const token of ['--premium-paper', '--premium-ink', '--premium-line',
    '--finance-paper-satin', '--gold-krem', '--font-sans']) {
    expect(ta + css).toContain(token);
    expect(css).toContain(token);
  }
  expect(css).toContain('.hk-v2-room-card');
  expect(css).toContain('.hk-v2-sheet-backdrop');
  expect(css).toContain('.hk-v2-bottom-nav');
  expect(css).toContain('@media (min-width: 1024px)');
  expect(css).toContain('@media (max-width: 1023px)');
});


test('all four summary cards are real buttons that open the corresponding live room status list', () => {
  expect(route).toContain("type SummaryStatus = 'dirty' | 'cleaning' | 'ready' | 'occupied'");
  expect(route).toContain('setSelectedSummaryStatus(key)');
  expect(route).toContain('aria-haspopup="dialog"');
  expect(route).toContain('disabled={rooms.loading || Boolean(rooms.error)}');
  expect(route).toContain('activeRooms.filter(room => room.status === selectedSummaryStatus).sort(roomOrder)');
  expect(route).toContain('aria-labelledby="hk-v2-status-heading"');
  expect(route).toContain('role="dialog" aria-modal="true"');
  expect(route).toContain('aria-label="Tutup daftar kamar"');
  expect(route).toContain(`Tidak ada kamar {statusLabel[selectedSummaryStatus]?.toLowerCase() ?? 'pada status ini'}`);
});

test('selecting one room replaces the status list with existing room details and authorized actions', () => {
  expect(route).toContain('onClick={() => openRoom(room.id)}');
  expect(route).toContain('setSelectedSummaryStatus(null)');
  expect(route).toContain('setSelectedRoomId(id)');
  expect(route).toContain('getType(room)');
  expect(route).toContain('selectedRoom.status === \'dirty\' && canAdvance');
  expect(route).toContain('selectedRoom.status === \'cleaning\' && canAdvance');
  expect(route).toContain("['dirty', 'cleaning'].includes(selectedRoom.status) && canOverride");
  expect(route).not.toContain('supabase.rpc(\'change_room_status\'');
  // Header belongs to the original application shell; PR #378 must not re-skin it.
  expect(css).toContain('.hk-v2-page-header { padding: 8px 0 17px; }');
  expect(css).toContain('.hk-v2-page-header { padding: 0 0 14px; }');
  expect(css).not.toContain('.hk-v2-page-header { margin-bottom: 14px;');
  expect(css).toContain('.hk-v2-status-backdrop');
  expect(css).toContain('.hk-v2-status-sheet');
  expect(css).toContain('.hk-v2-status-room');
  expect(css).toContain('@media (min-width: 1024px)');
  expect(css).toContain('prefers-reduced-motion');
});

test('P25 luxury 3D surfaces preserve original Housekeeping header and work in desktop/mobile', () => {
  expect(css).toContain('.hk-v2-overview .hk-v2-stat {');
  expect(css).toContain('inset 0 2px 0 rgba(255,255,255,.9)');
  expect(css).toContain('.hk-v3-maintenance-sheet {');
  expect(css).toContain('var(--gold-krem)');
  expect(css).toContain('.hk-v3-history-combined');
  expect(css).toContain('@media (max-width:1023px)');
  expect(css).toContain('@media (prefers-reduced-motion:reduce)');
  expect(css).toContain('.hk-v2-page-header { padding: 8px 0 17px; }');
  expect(css).not.toContain('.hk-v2-page-header { margin-bottom: 14px;');
});

test('one task = one recorded RPC, remote readback before success, and occupied-room block', () => {
  const src=readFileSync('src/components/perawatan-berkala.tsx','utf8');
  expect(src).toContain('record_housekeeping_maintenance');
  expect(src).toContain('locked.current = true');
  expect(src).toContain('pending.current = { key: task.key, id }');
  expect(src).toContain("supabase.from('housekeeping_maintenance')");
  expect(src).toContain('task.blocked || readOnly');
  expect(src).toContain('Menunggu akses kamar.');
  expect(src).toContain('Maksimal 72 jam');
  expect(src).not.toContain('Wajib setelah Check-out');
  expect(src).toContain("mode === 'history'");
  expect(src).not.toContain('Promise.all(');
  expect(src).not.toContain('Catat (');
  expect(route).toContain("bagian === 'perawatan'");
  expect(route).toContain('Perawatan Berkala sekarang berada di menu Tugas.');
});


test('integrated history is a true three-way filter, not duplicated panels', () => {
  expect(route).toContain("setHistoryView(item.key)");
  expect(route).toContain("historyView !== 'maintenance'");
  expect(route).toContain("historyView !== 'cleaning'");
  expect(route).toContain("key:'all',label:'Semua'");
  expect(route).toContain("key:'cleaning',label:'Pembersihan'");
  expect(route).toContain("key:'maintenance',label:'Perawatan'");
  expect(css).toContain('.hk-v3-history-topfilter button[aria-pressed="true"]');
});

test('P26 checklist shows 72h linen decision before all seven checks, and room detail shows real last change',()=>{
  const policy=readFileSync('src/lib/housekeeping-linen-policy.ts','utf8');
  const server=readFileSync('supabase/pending/20261210_housekeeping_sprei_72h_checklist_REVIEW_ONLY.sql','utf8');
  expect(policy).toContain('LINEN_LIMIT_HOURS = 72');
  expect(checklist).toContain('1. Pemeriksaan Sprei');
  expect(checklist).toContain('2. Checklist Kamar');
  expect(checklist).toContain('Masih Bersih');
  expect(checklist).toContain('Ganti Sprei');
  expect(checklist).toContain('hk_linen_status');
  expect(checklist).toContain('hk_linen_inspection_status');
  expect(checklist).toContain('canMarkLinenClean');
  expect(checklist).toContain('{linenChoice && items.map');
  expect(checklist).toContain("rpc('complete_housekeeping_checklist_with_linen'");
  expect(checklist).not.toContain("supabase.rpc('complete_housekeeping_checklist'");
  expect(route).toContain('Informasi Sprei');
  expect(route).toContain('Buka Checklist · Sprei + 7 Item');
  expect(route).toContain('Pemeriksaan Sprei');
  expect(route).toContain('linenRoomChecks(selectedRoom.id)');
  expect(server).toContain("CHECK (choice IN ('still_clean','changed'))");
  expect(server).toContain('BEFORE UPDATE OF status ON public.rooms');
  expect(css).toContain('.hk-v3-linen-choices');
  expect(css).toContain('.hk-v2-page-header { padding: 8px 0 17px; }');
  expect(css).not.toContain('.hk-v2-page-header { margin-bottom: 14px;');
});


test('LIVE compatibility: missing 72h RPC does not freeze Housekeeping completion', () => {
  expect(checklist).toContain('isLinenRpcMissing');
  expect(checklist).toContain('setLegacyFallback(missing)');
  expect(checklist).toContain("Mode operasional sementara: ganti sprei baru secara fisik");
  expect(checklist).toContain("linenChoice === 'changed' && allChecksPassed");
  expect(checklist).toContain("legacyFallback || !linenReading || !canStillClean");
  expect(checklist).toContain("(!linenReading && !legacyFallback)");
  expect(checklist).toContain("legacyFallback ? saveLegacyFallback() : save()");
  expect(checklist).toContain("rpc('record_housekeeping_maintenance'");
  expect(checklist).toContain("rpc('complete_housekeeping_checklist'");
  expect(checklist).toContain("supabase.from('housekeeping_maintenance')");
  expect(checklist).toContain("supabase.from('housekeeping_checklists')");
  expect(checklist).toContain("if (data.room_id !== roomId || data.result !== 'passed')");
  expect(checklist).toContain("Hasil belum dipastikan. Tekan Periksa Hasil");
  expect(route).toContain('linenChecks.refresh()');
  expect(route).not.toContain('linenChecks.refresh({ throwOnError: true })');
});

test('LIVE fallback never marks an X checklist READY or permits Masih Bersih without the official server', () => {
  expect(checklist).toContain("const allChecksPassed = items.every(item => checks[item.key] === true)");
  expect(checklist).toContain("legacyFallback || !linenReading || !canStillClean");
  expect(checklist).toContain("Mode sementara hanya mengizinkan Ganti Sprei");
  expect(checklist).toContain("if (!(await readLegacyReplacement()))");
  expect(checklist).toContain("if (verified !== 'passed')");
  expect(checklist).toContain("await onSaved('passed')");
  expect(route).toContain("supabase.from('rooms').select('status')");
});
