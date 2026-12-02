/** Display-only interpretation of a legacy, single-field expense note.
 * Existing B25 Expense form serializes "Keperluan Siapa — Untuk Pembayaran Apa".
 * Preserve that same order: prefix is Keperluan and suffix is Catatan;
 * NEVER rewrite finance_expenses.note or infer absent text.
 */
export function splitExpenseNote(note: string | null | undefined): {
  keperluan: string;
  catatan: string;
} {
  const source = (note ?? '').trim();
  if (!source) return { keperluan: '—', catatan: '—' };
  const separator = source.indexOf(' — ');
  if (separator > 0 && separator + 3 < source.length) {
    const keperluan = source.slice(0, separator).trim();
    const catatan = source.slice(separator + 3).trim();
    if (keperluan && catatan) return { keperluan, catatan };
  }
  // Older records may have no separator. Show entire original description
  // under Keperluan; do not fabricate Catatan.
  return { keperluan: source, catatan: '—' };
}

/** Cash-session owner, not merely the operator who created the expense.
 * The legacy finance_cash_sessions.opened_by matches employees.user_id.
 */
export function expenseCashSessionEmployee(
  sessionId: string,
  sessions: readonly { id: string; opened_by: string }[],
  employees: readonly { user_id: string | null; name: string }[],
): string {
  const session = sessions.find(row => row.id === sessionId);
  if (!session) return 'Tidak tersedia';
  const employee = employees.find(row => row.user_id === session.opened_by);
  return employee?.name?.trim() || 'Tidak tersedia';
}
