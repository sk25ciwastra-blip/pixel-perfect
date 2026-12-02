import { supabase } from '@/integrations/supabase/client';
import type { NotificationSources } from './notifikasi-operasional-events';

type RowArray<K extends keyof NotificationSources> = NotificationSources[K];
type QueryResult = { data: unknown; error: { message: string } | null };
type Loaded<K extends keyof NotificationSources> = { rows: RowArray<K>; problem: string | null };
function unpack<K extends keyof NotificationSources>(value: QueryResult, label: K): Loaded<K> {
  return { rows: (Array.isArray(value.data) ? value.data : []) as RowArray<K>,
    problem: value.error ? String(label) + ': ' + value.error.message : null };
}
/** The browser never writes to source operational tables. Respect RLS on every
 * read and do not use any privileged API key or cross-role SQL function.
 */
export async function fetchNotificationSources(role: string, userId: string): Promise<{
  sources: NotificationSources; problems: string[];
}> {
  const finance = role === 'owner' || role === 'supervisor';
  const operational = finance || role === 'receptionist';
  const canHK = finance || role === 'housekeeping';
  // Never query finance tables for housekeeping/investor. Source-data errors
  // remain explicit instead of incorrectly manufacturing success events.
  const [transactions, active, payments, charges, expenses, refunds, sessions, allocations, deposits, handoffs, housekeeping, employees] = await Promise.all([
    operational ? supabase.from('transactions')
      .select('id,transaction_number,status,created_at,updated_at,started_at,ends_at,scheduled_check_in,checked_out_at')
      .order('created_at', { ascending: false }).limit(120) : Promise.resolve({ data: [], error: null }),
    operational ? supabase.from('transactions')
      .select('id,transaction_number,status,created_at,updated_at,started_at,ends_at,scheduled_check_in,checked_out_at')
      .in('status', ['booking', 'check_in']).limit(150) : Promise.resolve({ data: [], error: null }),
    operational ? supabase.from('payments')
      .select('id,transaction_id,charge_event_id,idempotency_key,created_at,kind,amount')
      .order('created_at', { ascending: false }).limit(90) : Promise.resolve({ data: [], error: null }),
    operational ? supabase.from('finance_charge_events')
      .select('id,kind,transaction_id,amount')
      .order('created_at', { ascending: false }).limit(120) : Promise.resolve({ data: [], error: null }),
    finance ? supabase.from('finance_expenses')
      .select('id,expense_number,category,created_at,amount')
      .order('created_at', { ascending: false }).limit(80) : Promise.resolve({ data: [], error: null }),
    finance ? supabase.from('finance_refunds')
      .select('id,transaction_id,created_at,amount')
      .order('created_at', { ascending: false }).limit(80) : Promise.resolve({ data: [], error: null }),
    finance ? supabase.from('finance_cash_sessions')
      .select('id,opened_by,status,closed_at')
      .not('closed_at', 'is', null)
      .order('closed_at', { ascending: false }).limit(80) : Promise.resolve({ data: [], error: null }),
    finance ? supabase.from('finance_session_allocations')
      .select('id,session_id,allocation_type,amount,created_at')
      .order('created_at', { ascending: false }).limit(90) : Promise.resolve({ data: [], error: null }),
    operational ? (role === 'owner' || role === 'supervisor'
      ? supabase.from('finance_deposits')
        .select('id,session_id,submitted_by,amount,status,created_at,confirmed_at')
        .order('created_at', { ascending: false }).limit(80)
      : supabase.from('finance_deposits')
        .select('id,session_id,submitted_by,amount,status,created_at,confirmed_at')
        .eq('submitted_by', userId)
        .order('created_at', { ascending: false }).limit(80))
      : Promise.resolve({ data: [], error: null }),
    finance ? supabase.from('finance_drawer_handoffs')
      .select('id,status,created_at,confirmed_at')
      .order('created_at', { ascending: false }).limit(80) : Promise.resolve({ data: [], error: null }),
    canHK ? supabase.from('housekeeping_history')
      .select('id,room_id,to_status,action,created_at')
      .order('created_at', { ascending: false }).limit(70) : Promise.resolve({ data: [], error: null }),
    finance ? supabase.from('employees')
      .select('user_id,name')
      .limit(90) : Promise.resolve({ data: [], error: null }),
  ]);
  const decoded = {
    transactions: unpack(transactions, 'transactions'),
    active: unpack(active, 'transactions'),
    payments: unpack(payments, 'payments'),
    charges: unpack(charges, 'charges'),
    expenses: unpack(expenses, 'expenses'),
    refunds: unpack(refunds, 'refunds'),
    sessions: unpack(sessions, 'sessions'),
    allocations: unpack(allocations, 'allocations'),
    deposits: unpack(deposits, 'deposits'),
    handoffs: unpack(handoffs, 'handoffs'),
    housekeeping: unpack(housekeeping, 'housekeeping'),
    employees: unpack(employees, 'employees'),
  };
  // Payments for older still-active transactions must not disappear when a
  // property has more than 120 historical stays.
  const tx = new Map(decoded.transactions.rows.concat(decoded.active.rows).map(row => [row.id, row]));
  const missing = [...new Set(decoded.payments.rows.map(row => row.transaction_id))].filter(id => !tx.has(id));
  if (missing.length) {
    const extra = await supabase.from('transactions')
      .select('id,transaction_number,status,created_at,updated_at,started_at,ends_at,scheduled_check_in,checked_out_at')
      .in('id', missing.slice(0, 100));
    for (const row of unpack(extra, 'transactions').rows) tx.set(row.id, row);
    if (extra.error) decoded.transactions.problem = extra.error.message;
  }
  const problems = Object.values(decoded).flatMap(part => part.problem ? [part.problem] : []);
  return {
    sources: {
      transactions: [...tx.values()],
      payments: decoded.payments.rows,
      charges: decoded.charges.rows,
      expenses: decoded.expenses.rows,
      refunds: decoded.refunds.rows,
      sessions: decoded.sessions.rows,
      allocations: decoded.allocations.rows,
      deposits: decoded.deposits.rows,
      handoffs: decoded.handoffs.rows,
      housekeeping: decoded.housekeeping.rows,
      employees: decoded.employees.rows,
    },
    problems,
  };
}
