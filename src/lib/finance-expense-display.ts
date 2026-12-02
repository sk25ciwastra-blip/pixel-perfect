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

export type ExpenseOptionAlias = {
  option_id: string;
  kind: 'jenis' | 'keperluan';
  old_name: string;
};
export type ExpenseOptionName = {
  id: string;
  kind: string;
  name: string;
};

/** Existing finance rows keep their exact historical category and note.
 * In the UI, render the latest option label, matching by current name
 * (case-insensitive) or prior name recorded in append-only aliases.
 * If an option was deleted, retain the old label instead of guessing.
 */
export function displayExpenseOptionName(
  kind: 'jenis' | 'keperluan',
  source: string,
  options: readonly ExpenseOptionName[],
  aliases: readonly ExpenseOptionAlias[],
): string {
  const original = source.trim();
  if (!original || original === '—') return original || '—';
  const key = original.toLocaleLowerCase('id-ID');
  const current = options.find(option => option.kind === kind &&
    option.name.trim().toLocaleLowerCase('id-ID') === key);
  if (current) return current.name;
  const alias = aliases.find(item => item.kind === kind &&
    item.old_name.trim().toLocaleLowerCase('id-ID') === key);
  if (!alias) return original;
  return options.find(option => option.id === alias.option_id && option.kind === kind)?.name ?? original;
}
