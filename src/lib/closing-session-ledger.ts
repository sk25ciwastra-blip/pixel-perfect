/** Read-only count and amounts of ledger entries belonging to one finance session.
 * Counts mean individual payment/expense rows, not unique room transactions;
 * one combined-method transaction may create multiple payments.
 * Never infer a missing ledger is complete: callers must check loading/error.
 */
type Payment = { id: string; transaction_id: string; method: string; amount: number | string };
type Expense = { id: string; category: string; method: string; amount: number | string };

export function closingSessionLedger(payments: readonly Payment[], expenses: readonly Expense[]) {
  const paymentGroup = (method: 'CASH' | 'QRIS' | 'TRANSFER') => {
    const rows = payments.filter(p => p.method.trim().toUpperCase() === method);
    return { count: rows.length, amount: rows.reduce((total,p) => total + Number(p.amount),0) };
  };
  const expenseGroup = (method: 'CASH' | 'QRIS' | 'TRANSFER') => {
    const rows = expenses.filter(e => e.method.trim().toUpperCase() === method);
    return { count: rows.length, amount: rows.reduce((total,e) => total + Number(e.amount),0) };
  };
  const byCategory = expenses.reduce<Record<string,{count:number;amount:number}>>((groups,expense) => {
    const key = expense.category?.trim() || 'Lainnya';
    const entry = groups[key] ?? {count:0,amount:0};
    groups[key] = {count:entry.count+1,amount:entry.amount+Number(expense.amount)};
    return groups;
  }, {});
  return {
    cash: paymentGroup('CASH'), qris: paymentGroup('QRIS'), transfer: paymentGroup('TRANSFER'),
    pembayaran: payments.length,
    transaksiUnik: new Set(payments.map(p => p.transaction_id)).size,
    pengeluaran: {
      count: expenses.length,
      amount: expenses.reduce((sum,e)=>sum+Number(e.amount),0),
      cash: expenseGroup('CASH'), qris: expenseGroup('QRIS'), transfer: expenseGroup('TRANSFER'),
      byCategory,
    },
  };
}
