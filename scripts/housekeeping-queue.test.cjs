// Focused queue regressions only. No SDK, RPC, database or existing HK PASS suite.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
function load(file, mocks = {}) {
  const context = { exports: {}, require(name) {
    if (name in mocks) return mocks[name];
    if (['react','react/jsx-runtime'].includes(name)) return require(name);
    throw Error('Unexpected dependency: ' + name);
  } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText, context);
  return context.exports;
}
const helpers = load('src/lib/housekeeping-queue.ts');
const room = (id,status,active=true) => ({id,room_number:id,status,active,room_type_id:'type'});
test('Status selects active occupied/dirty only, irrespective of shortage; Checklist retains ongoing cleaning', () => {
  const rooms = [room('occupied','occupied'),room('dirty','dirty'),room('ready','ready'),
    room('cleaning','cleaning'),room('disabled','dirty',false),room('unknown','unknown')];
  const before = JSON.stringify(rooms);
  const status = helpers.housekeepingSections(rooms,'status');
  assert.deepEqual(Array.from(status,s=>s.key),['occupied','dirty']);
  assert.deepEqual(Array.from(status.flatMap(s=>s.rooms),r=>r.id),['occupied','dirty']);
  assert.deepEqual(Array.from(helpers.housekeepingSections(rooms,'checklist').flatMap(s=>s.rooms),r=>r.id),['cleaning']);
  assert.equal(helpers.housekeepingShortageNote({result:'needs_action',issue_note:'Handuk kurang satu'}),'Handuk kurang satu');
  assert.equal(helpers.housekeepingShortageNote({result:'needs_action',issue_note:' '}),'Kekurangan tercatat; rincian belum tersedia.');
  assert.equal(helpers.housekeepingShortageNote({result:'passed',issue_note:'old note'}),null);
  assert.equal(helpers.housekeepingShortageNote(),null);
  assert.equal(JSON.stringify(rooms),before);
});

function page(rows, area='status', position='owner') {
  let calls=0;
  const stub = ({children}) => React.createElement('span',null,children);
  const icons = new Proxy({}, {get:()=>()=>null});
  const api = load('src/routes/housekeeping.tsx', {
    // Static rendering must not authorize an action or open a confirmation.
    '@/components/premium-select': {PremiumSelect: ({children,...props})=>React.createElement('select',props,children)},
    '@/components/premium-confirmation': {usePremiumConfirmation:()=>async()=>{throw Error('Unexpected confirmation during render');}},
    '@/components/housekeeping.css': {},
    '@/components/housekeeping-v2.css': {},
    '@/components/housekeeping-stock-issues': {HousekeepingStockIssues:stub},
    '@/assets/header-transaksi.jpg': {default:'housekeeping-fixture.jpg'},
    '@/lib/housekeeping-ringkasan': {ringkasanHousekeeping:()=>({hari:0,minggu:0,bulan:0,tahun:'2026',grafik:[]})},
    '@/components/housekeeping-referensi': {GrafikReferensi:stub,PanelPerawatanReferensi:stub,PanelSelesaiReferensi:stub,RiwayatReferensi:stub,RingkasanSelesai:stub},
    '@tanstack/react-router': {createFileRoute:()=>options=>({...options,useSearch:()=>({bagian:area})}),Link:stub},
    '@/components/kerangka': {Kerangka:({children})=>React.createElement('main',null,children)},
    '@/components/ui/button': {Button:({children,disabled})=>React.createElement('button',{disabled},children)},
    '@/components/ui/input': {Input:()=>React.createElement('input')},
    '@/components/status-kamar': {LencanaStatus:({status})=>React.createElement('span',null,status)},
    '@/lib/housekeeping-queue': helpers,
    '@/lib/data-live': {useTable: name=>({rows: name==='rooms'?rows:name==='room_types'?[{id:'type',name:'Dummy type'}]:
      name==='housekeeping_checklists'?[{room_id:'OCCUPIED-ROOM',created_at:'2026-11-13T00:00:00Z',result:'needs_action',issue_note:'Handuk <kurang>'},
        {room_id:'READY-MISSING-ROOM',created_at:'2026-11-13T00:00:00Z',result:'needs_action',issue_note:'Kekurangan READY'}]:[],
      error:null,loading:false,refresh:async()=>{}})},
    '@/integrations/supabase/client': {supabase:{rpc(){calls++;throw Error('Unexpected RPC');}}},
    '@/lib/meta': {meta:()=>({})}, '@/lib/peran': {usePeran:()=>({posisiKode:position})},
    '@/components/checklist-housekeeping': {ChecklistHousekeeping:stub},
    '@/components/perawatan-berkala': {PerawatanBerkala:stub},
    'lucide-react': icons, '@/lib/konteks-header': {konteksHeader:{'/housekeeping':'Fixture context'}},
  });
  const before=JSON.stringify(rows),html=renderToStaticMarkup(React.createElement(api.Route.component));
  assert.equal(calls,0);assert.equal(JSON.stringify(rows),before);
  return html;
}
const rows = () => [room('OCCUPIED-ROOM','occupied'),room('DIRTY-ROOM','dirty'),room('READY-MISSING-ROOM','ready'),
  room('READY-ROOM','ready'),room('CLEANING-ROOM','cleaning'),room('DISABLED-ROOM','dirty',false),room('01','occupied')];

test('new Kamar page lists all active statuses, not archived or room 01, with shortage indication', () => {
  const html=page(rows());
  for (const id of ['OCCUPIED-ROOM','DIRTY-ROOM','READY-MISSING-ROOM','READY-ROOM','CLEANING-ROOM']) {
    assert.match(html,new RegExp(id));
  }
  assert.doesNotMatch(html,/DISABLED-ROOM/);
  assert.match(html,/Ada catatan kendala/);
  assert.match(html,/Detail Kamar OCCUPIED-ROOM/);
  assert.match(html,/Detail Kamar READY-ROOM/);
  const source=fs.readFileSync('src/routes/housekeeping.tsx','utf8');
  // Details/actions remain behind a room-specific sheet, not bulk actions.
  assert.match(source,/hk-v2-sheet-backdrop/);
  assert.doesNotMatch(source,/Pilih Semua|startSelected/);
});
test('new Tugas view shows cleaning before dirty, excludes occupied and ready, and drops finished room', () => {
  const html=page(rows(),'checklist');
  assert.match(html,/CLEANING-ROOM/);assert.match(html,/DIRTY-ROOM/);
  assert.doesNotMatch(html,/OCCUPIED-ROOM|READY-MISSING-ROOM|READY-ROOM|DISABLED-ROOM/);
  assert.ok(html.indexOf('CLEANING-ROOM')<html.indexOf('DIRTY-ROOM'));
  const finished=rows().map(r=>r.id==='CLEANING-ROOM'?{...r,status:'ready'}:r);
  assert.doesNotMatch(page(finished,'checklist'),/CLEANING-ROOM/);
  assert.match(page(finished,'status'),/CLEANING-ROOM/);
});
test('role-specific actions exist only behind previous server roles; occupied never has a cleanup action', () => {
  const source=fs.readFileSync('src/routes/housekeeping.tsx','utf8');
  assert.match(source,/selectedRoom.status === 'dirty' && canAdvance/);
  assert.match(source,/selectedRoom.status === 'cleaning' && canAdvance/);
  assert.match(source,/\['dirty', 'cleaning'\].includes\(selectedRoom.status\) && canOverride/);
  assert.match(source,/posisiKode === 'owner' \|\| posisiKode === 'supervisor'/);
  assert.match(source,/supabase.rpc\('advance_room_cleaning'/);
  assert.match(source,/supabase.rpc\('override_room_ready'/);
  // Pure rendering cannot invoke an RPC, regardless of role.
  for(const role of ['housekeeping','inspector','owner']) {
    page(rows(),'status',role);page(rows(),'checklist',role);
  }
});

test('Beranda renders correct active-room totals as accessible clickable status buttons', () => {
  const html=page(rows(),'beranda','housekeeping');
  assert.match(html,/aria-label="Lihat 1 kamar Perlu Dibersihkan"/);
  assert.match(html,/aria-label="Lihat 1 kamar Sedang Dibersihkan"/);
  assert.match(html,/aria-label="Lihat 2 kamar Siap"/);
  assert.match(html,/aria-label="Lihat 1 kamar Terisi"/);
  assert.match(html,/aria-haspopup="dialog"/);
  assert.doesNotMatch(html,/DISABLED-ROOM/);
  assert.doesNotMatch(html,/READY-MISSING-ROOM/); // Room detail is only rendered when opened.
});
