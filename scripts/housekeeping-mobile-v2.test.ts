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
  expect(nav).toContain("search={{ bagian: 'perawatan' }}");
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
  expect(checklist).toContain("supabase.rpc('complete_housekeeping_checklist'");
  expect(checklist).toContain('const checklistId = useRef(crypto.randomUUID())');
  expect(checklist).toContain('if (inFlight.current) return');
  expect(checklist).toContain('setUncertain(true)');
  expect(checklist).toContain('if (!committed.current)');
});

test('All seven original checklist items retained, progress and sticky Save, no new database function', () => {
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
