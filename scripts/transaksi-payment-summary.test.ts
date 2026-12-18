import { describe, expect, it } from 'vitest';
import { summarizeTransactionPayments, transactionPaymentTotal, totalVisibleTransactionPayments } from '../src/lib/transaksi-payment-summary';

describe('Ringkasan pembayaran pada halaman Transaksi (baca-saja)', () => {
  it('menghitung DP QRIS + pelunasan CASH per transaksi sekali, tidak memakai harga kamar', () => {
    const rows = [
      { transaction_id: 'booking-a', method: 'QRIS', amount: 50_000 },
      { transaction_id: 'booking-a', method: 'Cash', amount: 50_000 },
      { transaction_id: 'booking-b', method: 'Cash', amount: 120_000 },
      { transaction_id: 'booking-b', method: 'QRIS', amount: '80_000'.replace('_', '') },
    ];
    const byTransaction = summarizeTransactionPayments(rows);
    expect(byTransaction['booking-a']).toEqual({
      label: 'QRIS + CASH', cash: 50_000, qris: 50_000, transfer: 0, total: 100_000,
    });
    expect(totalVisibleTransactionPayments(['booking-a', 'booking-b'], byTransaction)).toEqual({
      cash: 170_000, qris: 130_000, transfer: 0, total: 300_000,
    });
  });

  it('membedakan TRANSFER dan hanya menghitung ID transaksi yang terlihat pada halaman', () => {
    const byTransaction = summarizeTransactionPayments([
      { transaction_id: 'A', method: 'Cash', amount: 120_000 },
      { transaction_id: 'B', method: 'Transfer', amount: 30_000 },
      { transaction_id: 'C', method: 'QRIS', amount: 400_000 },
    ]);
    expect(totalVisibleTransactionPayments(['A', 'B'], byTransaction)).toEqual({
      cash: 120_000, qris: 0, transfer: 30_000, total: 150_000,
    });
    expect(totalVisibleTransactionPayments(['A', 'A', 'C'], byTransaction)).toEqual({
      cash: 120_000, qris: 400_000, transfer: 0, total: 520_000,
    });
  });

  it('menggabungkan metode sama ke satu label kapital tanpa menghilangkan penerimaan', () => {
    const summary = summarizeTransactionPayments([
      { transaction_id: 'A', method: ' cash ', amount: '10000' },
      { transaction_id: 'A', method: 'Cash', amount: 5000 },
      { transaction_id: 'A', method: 'qris', amount: 5000 },
    ]);
    expect(summary['A']?.label).toBe('CASH + QRIS');
    expect(summary['A']?.total).toBe(20_000);
    expect(summary['A']?.cash).toBe(15_000);
  });

  it('menyatukan nominal per ID dan footer ketika pembayaran tambahan tercatat', () => {
    const payments = [
      { transaction_id: 'overtime', method: 'Cash', amount: 90_000 },
      { transaction_id: 'pindah', method: 'Cash', amount: 125_000 },
      { transaction_id: 'tambah', method: 'Cash', amount: 100_000 },
      { transaction_id: 'extend', method: 'QRIS', amount: 150_000 },
      { transaction_id: 'dp', method: 'Transfer', amount: 60_000 },
      { transaction_id: 'lain', method: 'Cash', amount: 500_000 },
    ];
    const ids = ['overtime', 'pindah', 'tambah', 'extend', 'dp', 'belum-bayar'];
    const before = summarizeTransactionPayments(payments);
    expect(transactionPaymentTotal('overtime', before)).toBe(90_000);
    const after = summarizeTransactionPayments([
      ...payments,
      { transaction_id: 'overtime', method: 'Cash', amount: 50_000 },
      { transaction_id: 'pindah', method: 'Cash', amount: 35_000 },
      { transaction_id: 'tambah', method: 'QRIS', amount: 50_000 },
      { transaction_id: 'extend', method: 'Transfer', amount: 100_000 },
    ]);
    expect(ids.map(id => transactionPaymentTotal(id, after))).toEqual([140_000, 160_000, 150_000, 250_000, 60_000, 0]);
    expect(after['tambah']?.label).toBe('CASH + QRIS');
    expect(after['extend']?.label).toBe('QRIS + TRANSFER');
    const footer = totalVisibleTransactionPayments(ids, after);
    expect(footer).toEqual({ cash: 400_000, qris: 200_000, transfer: 160_000, total: 760_000 });
    expect(footer.total).toBe(ids.reduce((sum, id) => sum + transactionPaymentTotal(id, after), 0));
    expect(footer.total - totalVisibleTransactionPayments(ids, before).total).toBe(235_000);
    expect(totalVisibleTransactionPayments([...ids, 'overtime'], after)).toEqual(footer);
  });

  it('menolak nominal atau metode rusak dan tidak menampilkan total palsu', () => {
    expect(() => summarizeTransactionPayments([{transaction_id:'A',method:'Cash',amount:'tidak valid'}])).toThrow(/Nominal pembayaran tidak valid/);
    expect(() => summarizeTransactionPayments([{transaction_id:'A',method:'tunai?',amount:10}])).toThrow(/Metode pembayaran tidak dikenal/);
    expect(() => summarizeTransactionPayments([{transaction_id:'A',method:'QRIS',amount:-1}])).toThrow(/Nominal pembayaran tidak valid/);
    expect(() => summarizeTransactionPayments([{transaction_id:'A',method:'Cash',amount:1.5}])).toThrow(/Nominal pembayaran tidak valid/);
    const x=summarizeTransactionPayments([]);
    expect(totalVisibleTransactionPayments([],x).total).toBe(0);
  });
});
