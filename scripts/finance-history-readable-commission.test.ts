import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { closingCommissionFigures } from '../src/lib/finance-closing-commission-history';

test('Legacy two-day FINAL session: 228k official corrected, zero real Cash commission payment',()=>{
 const result=closingCommissionFigures({expected_cash:1212500,physical_cash_count:1212500},228000,[],true);
 expect(result).toMatchObject({official:228000,cashPaid:0,remaining:228000,status:'Pembayaran belum tercatat'});
});
test('Automatic 2 Dec FINAL: 149k officially reserved, not falsely described as paid',()=>{
 const result=closingCommissionFigures({
   commission_due:149000,commission_paid_cash:0,commission_reserved:149000,
 },null,[],true);
 expect(result).toMatchObject({official:149000,cashPaid:0,remaining:149000,status:'Pembayaran belum tercatat'});
});
test('Cash commission payout is displayed separately and only when actually booked',()=>{
 const result=closingCommissionFigures({commission_due:228000},null,[
   {method:'CASH',category:'Komisi',amount:50000},
 ],true);
 expect(result).toMatchObject({official:228000,cashPaid:50000,remaining:178000,status:'Pembayaran tercatat sebagian'});
});
test('Snapshot vs real Cash expense conflict is explicit, not silently reconciled',()=>{
 const result=closingCommissionFigures({commission_due:149000,commission_paid_cash:0},null,[
   {method:'CASH',category:'KOMISI',amount:25000}
 ],true);
 expect(result.status).toBe('Perlu rekonsiliasi');
 expect(result.expenseMismatch).toBe(true);
});
test('Missing or restricted official values remain unverified rather than fabricated as zero',()=>{
 const result=closingCommissionFigures({cash_received:2300000},null,[],false);
 expect(result.official).toBeNull();
 expect(result.cashPaid).toBeNull();
 expect(result.remaining).toBeNull();
 expect(result.status).toBe('Komisi belum terverifikasi');
});
test('Read-only official commission RPC handles older sessions and preserves rounding',()=>{
 const code=readFileSync('src/lib/finance-closing-commission-history.ts','utf8');
 expect(code).toContain("rpc('read_finance_retro_commission'");
 expect(code).toContain("'payable_total'");
 expect(code).toContain("'SESSION_PERCENTAGE_TOTAL_FLOOR_RP1000'");
 expect(code).toContain("session.status === 'FINAL'");
 expect(code).not.toContain("rpc('set_finance_commission_config'");
});
test('Both Closing views display commission liability, paid Cash and remaining balance',()=>{
 const finance=readFileSync('src/routes/keuangan.tsx','utf8');
 const report=readFileSync('src/routes/laporan.tsx','utf8');
 expect(finance).toContain('Komisi Resmi');
 expect(finance).toContain('Dibayar Cash');
 expect(finance).toContain('Sisa Komisi');
 expect(finance).toContain('closingCommissionFigures(');
 expect(finance).not.toContain("return paid.length ? rupiah(paid.reduce((sum,e) => sum + Number(e.amount), 0)) : 'Belum tercatat'");
 expect(report).toContain('Komisi Resmi Sesi');
 expect(report).toContain('Komisi benar-benar dibayar Cash');
 expect(report).toContain('Sisa Komisi belum tercatat dibayar');
});
test('Expense archive displays warm white ordered rows with stable page index',()=>{
 const expense=readFileSync('src/components/riwayat-pengeluaran-keuangan.tsx','utf8');
 const css=readFileSync('src/components/keuangan.css','utf8');
 expect(expense).toContain('kf-expense-warm-table');
 expect(expense).toContain('index + 1');
 expect(expense).toContain('colSpan={8}');
 expect(expense).toContain('colSpan={9}'); // Empty state with Aksi
 expect(expense).toContain('colSpan={8}'); // Footer labels
 expect(expense).toContain('No.');
 expect(css).toContain('.kf-expense-warm-table');
 expect(css).toContain('background:#fffaf0');
 expect(css).toContain('color:#2f2a23');
});
test('Deposit history has grouped premium transaction-style detail and no raw Owner UUID fallback',()=>{
 const old=readFileSync('src/components/riwayat-setoran-keuangan.tsx','utf8');
 const dialog=readFileSync('src/components/setoran-history-detail-dialog.tsx','utf8');
 const css=readFileSync('src/components/keuangan.css','utf8');
 expect(old).toContain('<SetoranHistoryDetailDialog');
 expect(old).not.toContain("byUser.get(selected.confirmed_by ?? '') ?? (selected.confirmed_by || '—')");
 expect(dialog).toContain('data-deposit-history-premium');
 expect(dialog).toContain('Rekonsiliasi dengan Closing');
 expect(dialog).toContain("rpc('read_visible_finance_deposit_totals_v2'");
 expect(dialog).toContain('Owner (Pemilik)');
 expect(dialog).toContain('Petugas & Persetujuan');
 expect(dialog).toContain('Owner (Pemilik)');
 expect(dialog).toContain('Status sesi');
 expect(dialog).toContain('Sisa Setoran setelah persetujuan Owner');
 expect(dialog).toContain('Identitas Audit');
 expect(dialog).toContain('max-h-[min(92dvh,860px)]');
 expect(css).toContain('.kf-setoran-history-section');
 expect(css).toContain('.kf-setoran-history-detail-row');
 expect(dialog).not.toContain("onClick={()=>void decideDeposit(");
});
