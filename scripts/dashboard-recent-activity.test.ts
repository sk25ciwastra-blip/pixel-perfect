import { test, expect } from 'bun:test';
import { dashboardPaymentType, groupDashboardPayments, type DashboardPayment } from '../src/lib/dashboard-recent-activity';

const sample = (id: string, overrides: Partial<DashboardPayment> = {}): DashboardPayment => ({
  id, transaction_id: 'trx-1', kind: 'payment', amount: 50_000,
  method: 'Cash', created_at: '2026-12-06T07:40:00.123456Z',
  charge_event_id: null, ...overrides,
});

test('two simultaneous payment methods form one visible activity without losing money', () => {
  const payments = groupDashboardPayments([
    sample('cash', { amount: 30_000 }),
    sample('qris', { method: 'QRIS', amount: 50_000 }),
  ]);
  expect(payments).toHaveLength(1);
  expect(payments[0].nominal).toBe(80_000);
  expect(payments[0].metode).toEqual(['Cash', 'QRIS']);
});

test('DP and later balance or distinct extends are never merged', () => {
  const payments = groupDashboardPayments([
    sample('dp', { kind: 'dp', amount: 40_000 }),
    sample('balance', { amount: 60_000, created_at: '2026-12-06T08:10:00Z' }),
    sample('extend1', { amount: 20_000, charge_event_id: 'charge-1' }),
    sample('extend2', { amount: 20_000, charge_event_id: 'charge-2' }),
  ]);
  expect(payments).toHaveLength(4);
  expect(payments.reduce((sum, p) => sum + p.nominal, 0)).toBe(140_000);
});

test('a charge event kind takes precedence; never invent ExtraGuest from a room count', () => {
  expect(dashboardPaymentType('charge', 'extend', null, '2026-12-06')).toBe('Extend');
  expect(dashboardPaymentType('payment', 'overtime', null, '2026-12-06')).toBe('Overtime');
  expect(dashboardPaymentType('extra_guest', null, null, '2026-12-06')).toBe('ExtraGuest');
  expect(dashboardPaymentType('payment', null, '2026-12-06', '2026-12-06')).toBe('Booking');
  expect(dashboardPaymentType('payment', null, null, '2026-12-06')).toBe('Walk-in');
  expect(dashboardPaymentType('payment', null, null, null)).toBe('Pembayaran');
});
