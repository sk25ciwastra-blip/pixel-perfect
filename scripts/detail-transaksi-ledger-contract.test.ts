import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { hitungRincianTransaksi, durasiLewatBatas } from '../src/lib/detail-transaksi-finance';

const overtime={id:'overtime-142',kind:'overtime',amount:50000};
const payment=(id:string, amount:number, charge_event_id:string|null=null)=>({id,amount,charge_event_id});

describe('Detail Transaksi: financial totals are ledger-derived, not decoration',()=>{
  test('7 Dec LIVE-shaped transaction 142: package Cash 70k + overtime Transfer 50k',()=>{
    const r=hitungRincianTransaksi({
      priceSnapshot:70000,extraGuestCharge:0,chargeEvents:[overtime],
      payments:[payment('initial',70000),payment('late-transfer',50000,'overtime-142')],
    });
    expect(r.valid).toBe(true);
    expect(r.base).toBe(70000);
    expect(r.amounts.overtime).toBe(50000);
    expect(r.billed).toBe(120000);
    expect(r.paid).toBe(120000);
    expect(r.outstanding).toBe(0);
    expect(r.overpaid).toBe(0);
    expect(durasiLewatBatas('2026-12-07T03:39:01Z','2026-12-07T04:53:13Z')).toBe('1 jam 14 menit');
  });

  test('extra guests and room transfer fees already within price_snapshot are not added twice',()=>{
    const r=hitungRincianTransaksi({
      priceSnapshot:190000,extraGuestCharge:50000,
      chargeEvents:[
        {id:'extra',kind:'extra_guest',amount:50000},
        {id:'move',kind:'room_transfer',amount:20000},
        {id:'extend',kind:'extend',amount:30000},
      ],
      payments:[
        payment('base',120000),
        payment('extra-paid',50000,'extra'),
        payment('transfer-paid',20000,'move'),
        payment('extend-paid',30000,'extend'),
      ],
    });
    expect(r.valid).toBe(true);
    expect(r.base).toBe(120000);
    expect(r.billed).toBe(220000);
    expect(r.paid).toBe(220000);
    expect(r.outstanding).toBe(0);
  });

  test('hidden event linked to payment must NOT display a falsely settled invoice',()=>{
    const r=hitungRincianTransaksi({
      priceSnapshot:70000,extraGuestCharge:0,chargeEvents:[],
      payments:[payment('initial',70000),payment('hidden',50000,'invisible-overtime')],
    });
    expect(r.valid).toBe(false);
    expect(r.issues.join(' ')).toContain('belum dapat diakses');
    expect(r.billed).toBe(70000);
  });

  test('mismatched charge receipt / duplicate events fail closed',()=>{
    const wrong=hitungRincianTransaksi({
      priceSnapshot:70000,extraGuestCharge:0,chargeEvents:[overtime],
      payments:[payment('initial',70000),payment('partial',40000,'overtime-142')],
    });
    expect(wrong.valid).toBe(false);
    expect(wrong.issues.join(' ')).toContain('belum cocok');
    const duplicate=hitungRincianTransaksi({
      priceSnapshot:70000,extraGuestCharge:0,chargeEvents:[overtime,overtime],
      payments:[payment('initial',70000),payment('late',50000,'overtime-142')],
    });
    expect(duplicate.valid).toBe(false);
  });

  test('overpayment and missing financial snapshot have explicit statuses',()=>{
    const over=hitungRincianTransaksi({
      priceSnapshot:70000,extraGuestCharge:0,chargeEvents:[],
      payments:[payment('paid',80000)],
    });
    expect(over.valid).toBe(true);
    expect(over.outstanding).toBe(0);
    expect(over.overpaid).toBe(10000);
    const unknown=hitungRincianTransaksi({
      priceSnapshot:null,extraGuestCharge:0,chargeEvents:[],payments:[],
    });
    expect(unknown.valid).toBe(false);
    expect(unknown.billed).toBeNull();
  });

  test('detail UI renders recorded Extend/Overtime data and never hardcodes placeholder dashes',()=>{
    const detail=readFileSync('src/components/detail-transaksi.tsx','utf8');
    expect(detail).toContain("hitungRincianTransaksi({");
    expect(detail).toContain("const extendEvents = transactionCharges.filter(event => event.kind === 'extend')");
    expect(detail).toContain("const overtimeEvents = transactionCharges.filter(event => event.kind === 'overtime')");
    expect(detail).toContain("detailChargeLabel[event.kind as DetailChargeKind]");
    expect(detail).toContain("const financeVerified = !financeLoading && !financeError && rincian.valid");
    expect(detail).toContain("Muat ulang rincian");
    expect(detail).not.toContain('<Baris label="Kelebihan Waktu">—</Baris>');
    expect(detail).not.toContain('<Baris label="Kode Paket">—</Baris>');
  });
});
