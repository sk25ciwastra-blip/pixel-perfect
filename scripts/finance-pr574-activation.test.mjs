import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { executePr574Activation } from '../src/lib/finance-pr574-activation.ts';

test('exact audited amount, sequential authenticated RPCs, successful idempotent retry', async () => {
  const calls=[];
  await executePr574Activation(async (name,args) => {
    calls.push([name,args]);
    return {data:{status:'ALREADY_APPLIED'},error:null};
  });
  assert.deepEqual(calls,[
    ['apply_finance_percentage_schedule_20261231',{_expected_count:5,_expected_gross:640000,_expected_commission:44800}],
    ['apply_finance_closing_correction_20261230',undefined],
  ]);
});
test('failure or unknown schedule status prevents correction',async()=>{
  for(const response of [{data:null,error:{message:'Buku komisi berubah'}},{data:{status:'UNKNOWN'},error:null}]){
    let calls=0;
    await assert.rejects(executePr574Activation(async()=>{calls++;return response;}));
    assert.equal(calls,1);
  }
});
test('partial correction failure is surfaced, not reported as success', async()=>{
  let calls=0;
  await assert.rejects(executePr574Activation(async()=>++calls===1?{data:{status:'APPLIED'},error:null}:{data:null,error:{message:'Setoran berubah'}}),/Jadwal aktif; koreksi belum dikonfirmasi/);
});
test('normal UI never renders control; Owner gate before section, explicit click only',()=>{
  const route=readFileSync('src/routes/pengaturan-keuangan.tsx','utf8');
  const control=readFileSync('src/components/finance-pr574-activation.tsx','utf8');
  assert.ok(route.indexOf('if (!isOwner)')<route.indexOf('<FinancePr574Activation'));
  assert.match(route,/posisiKode === 'owner' && !training.is_training/);
  assert.match(control,/window.location.hash === '#aktivasi-pr574'/);
  assert.match(control,/if \(!visible\) return null/);
  assert.match(control,/onClick=\{\(\) => void activate\(\)\}/);
  assert.match(control,/if \(inFlight.current \|\| complete\) return/);
});
