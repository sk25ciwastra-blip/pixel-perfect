import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { closingSessionLedger } from '../src/lib/closing-session-ledger';

const pays=[
  ...Array.from({length:17},(_,i)=>({
    id:'cash-'+i, transaction_id:'trx-'+i, method:'Cash', amount:i===16?105000:95000,
  })),
  ...Array.from({length:4},(_,i)=>({
    id:'qris-'+i, transaction_id:i===0?'trx-0':'qris-trx-'+i,
    method:i===0?'qris':'QRIS',amount:i===3?150000:120000,
  })),
];
const exps=[
  ...[20000,20500].map((amount,i)=>({id:'opex-'+i,method:'CASH',category:'Opex',amount})),
  ...Array.from({length:10},(_,i)=>({
    id:'prive-'+i,method:'Cash',category:'Prive',amount:20300,
  })),
];

test('LIVE scenario 2 Dec: counts per payment/expense record and amounts reconcile',()=>{
 const ledger=closingSessionLedger(pays,exps);
 expect(ledger.cash).toEqual({count:17,amount:1625000});
 expect(ledger.qris).toEqual({count:4,amount:510000});
 expect(ledger.transfer).toEqual({count:0,amount:0});
 expect(ledger.pembayaran).toBe(21);
 expect(ledger.transaksiUnik).toBe(20);
 expect(ledger.pengeluaran.count).toBe(12);
 expect(ledger.pengeluaran.amount).toBe(243500);
 expect(ledger.pengeluaran.cash).toEqual({count:12,amount:243500});
 expect(ledger.pengeluaran.byCategory['Opex']).toEqual({count:2,amount:40500});
 expect(ledger.pengeluaran.byCategory['Prive']).toEqual({count:10,amount:203000});
 expect(ledger.cash.amount-ledger.pengeluaran.cash.amount).toBe(1381500);
 expect(pays.length).toBe(21);
 expect(exps.length).toBe(12);
});

test('Closing UI uses same selected session ledger and never writes accounting figures',()=>{
 const src=readFileSync('src/routes/keuangan.tsx','utf8');
 const css=readFileSync('src/components/keuangan.css','utf8');
 expect(src).toContain('closingSessionLedger(sessionPayments, sessionExpenses)');
 expect(src).toContain('data-closing-ledger-breakdown');
 expect(src).toContain('Rincian Penerimaan & Pengeluaran Sesi');
 expect(src).toContain("closingLedger.cash.count + ' pembayaran'");
 expect(src).toContain("closingLedger.pengeluaran.count + ' pengeluaran'");
 expect(src).toContain("closingLedger.transaksiUnik + ' transaksi");
 expect(src).toContain('closingLedger.pengeluaran.byCategory');
 expect(src).toContain('closingLedgerMismatch');
 expect(src).toContain('onClick={() => void refreshClosingReadOnly()}');
 expect(src).toContain('Periksa & Finalkan Closing');
 expect(src).toContain('Konfirmasi Pembayaran Komisi Cash');
 expect(css).toContain('.kf-closing-summary-detailed > div:nth-last-child(2) { display:block; }');
 expect(src).not.toContain('Isi manual jumlah pembayaran');
});
