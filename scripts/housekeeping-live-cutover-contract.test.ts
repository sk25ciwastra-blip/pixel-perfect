import {test,expect} from 'bun:test';
import {readFileSync} from 'node:fs';
import {deriveMaintenanceTasks} from '../src/lib/housekeeping-maintenance-tasks';
const sql=readFileSync('supabase/pending/20261210_housekeeping_sprei_72h_checklist_REVIEW_ONLY.sql','utf8');
const route=readFileSync('src/routes/housekeeping.tsx','utf8');

test('initial deployment leaves old PWA ready transitions working until cutover',()=>{
  expect(sql).toContain('hk_linen_policy_config');
  expect(sql).toContain('enforce_ready boolean NOT NULL DEFAULT false');
  expect(sql).toContain('IF NOT COALESCE((SELECT enforce_ready');
  expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.hk_maintenance_transaction_events()');
  expect(sql).toContain("t.status::text='check_in'");
  expect(sql).toContain('t.demo_archived_at IS NULL');
  expect(sql).toContain('public.can_housekeeping(auth.uid())');
  expect(sql).not.toContain('SELECT t.*');
});
test('room detail refreshes real physical changes and inspection decisions after saving',()=>{
  // The LIVE linen table can be absent during the staged cutover.
  // Only existing tables have a strict refresh; the optional one is best-effort.
  expect(route).toContain('linenChecks.refresh()');
  expect(route).not.toContain('linenChecks.refresh({ throwOnError: true })');
  expect(route).toContain('maintenance.refresh({ throwOnError: true })');
});
test('occupied stay deadline is anchored to linen replacement, never latest check-in',()=>{
  const args={
    rooms:[{id:'r07',room_number:'07',room_type_id:'standard',active:true,status:'occupied'}],
    roomTypeNames:{standard:'Standard'},
    maintenance:[{room_id:'r07',work_type:'linen',location_code:'07',
      operational_date:'2026-12-01',performed_at:'2026-12-01T08:00:00+07:00',
      performed_by_name:'HK'}],
    transactions:[{room_id:'r07',status:'check_in',started_at:'2026-12-09T14:00:00+07:00',
      checked_out_at:null}],
    issues:[],todayWib:'2026-12-10',nowMs:Date.parse('2026-12-10T17:00:00+07:00')
  };
  const due=deriveMaintenanceTasks(args);
  expect(due.find(task=>task.workType==='linen')).toMatchObject({blocked:true,reason:'stay'});
  const fresh=deriveMaintenanceTasks({...args,maintenance:[
    {...args.maintenance[0],performed_at:'2026-12-10T08:00:00+07:00',
      operational_date:'2026-12-10'}]});
  expect(fresh.some(task=>task.workType==='linen')).toBe(false);
  const missing=deriveMaintenanceTasks({...args,maintenance:[]});
  expect(missing.find(task=>task.workType==='linen')?.blocked).toBe(true);
});

test('server rejects future linen dates and checks the latest event in READY guard',()=>{
  expect(sql).toContain('last_change > checked_at');
  expect(sql).toContain('latest_change <= checked_at');
  expect(sql).toContain("latest_change > checked_at-INTERVAL '72 hours'");
  expect(sql).toContain('m.performed_at <= checked_at');
});
test('locked retry binds actor, answers and choice; legacy conflict cannot report success',()=>{
  expect(sql.indexOf('FOR UPDATE;')).toBeLessThan(sql.indexOf('SELECT i.* INTO already'));
  expect(sql).toContain('already.performed_by IS DISTINCT FROM auth.uid()');
  expect(sql).toContain('already.answers IS DISTINCT FROM request_answers');
  expect(sql).toContain('official_id IS DISTINCT FROM _checklist_id');
  expect(sql).toContain("c.result='passed' AND r.id=_room_id AND r.status::text='ready'");
  expect(sql).toContain('P26: LIVE housekeeping contract drift');
});
