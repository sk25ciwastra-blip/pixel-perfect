import { useRef, useState } from 'react';
import { AlertTriangle, Pencil, Trash2, X } from 'lucide-react';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { RupiahInput } from '@/components/rupiah-input';
import { rpc } from '@/lib/data-live';
import { rupiah } from '@/lib/data-contoh';
import { splitExpenseNote } from '@/lib/finance-expense-display';
import '@/components/finance-expense-mutation.css';

export type EditableExpense = {
  id: string;
  expense_number: string | null;
  category: string;
  note: string;
  method: string;
  amount: number;
  recorded_by: string;
  session_id: string;
  created_at: string;
};
export type ExpenseMutation = { action: 'EDIT' | 'DELETE'; expense: EditableExpense };
export type ExpenseMutationSuccess = { action: 'EDIT' | 'DELETE'; expenseNumber: string };

export function ExpenseMutationDialog({ selected, categoryChoices, purposeChoices, onCancel, onSaved }: {
  selected: ExpenseMutation;
  categoryChoices: string[];
  purposeChoices: string[];
  onCancel: () => void;
  onSaved: (value: ExpenseMutationSuccess) => void;
}) {
  const { expense, action } = selected;
  const initial = splitExpenseNote(expense.note);
  const [category, setCategory] = useState(expense.category);
  const [purpose, setPurpose] = useState(initial.keperluan);
  const [note, setNote] = useState(initial.catatan === '—' ? '' : initial.catatan);
  const [amount, setAmount] = useState(String(expense.amount));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef({ fingerprint: '', key: crypto.randomUUID() });
  const mutationNumber = expense.expense_number ?? 'Tanpa nomor';
  const nextNote = note.trim() ? purpose.trim() + ' — ' + note.trim() : purpose.trim();
  const nextAmount = Number(amount);
  const validAmount = Number.isSafeInteger(nextAmount) && nextAmount > 0 && nextAmount <= 1_000_000_000;
  const changed = category.trim() !== expense.category || nextNote !== expense.note || nextAmount !== expense.amount;
  const canSubmit = reason.trim().length >= 5 && !busy &&
    (action === 'DELETE' || (validAmount && category.trim().length > 0 &&
      purpose.trim().length > 0 && changed));
  async function submit() {
    if (!canSubmit) return;
    const payload = {
      _expense_id: expense.id, _action: action,
      _expected: { amount: expense.amount, method: expense.method,
        category: expense.category, note: expense.note },
      _changes: action === 'EDIT'
        ? { amount: nextAmount, method: expense.method, category: category.trim(), note: nextNote }
        : {},
      _reason: reason.trim(),
    };
    const fingerprint = JSON.stringify(payload);
    if (fingerprint !== attempt.current.fingerprint) {
      attempt.current = { fingerprint, key: crypto.randomUUID() };
    }
    setBusy(true); setError('');
    try {
      const response = await rpc('manage_finance_expense', {
        ...payload, _request_key: attempt.current.key,
      });
      if (response.error) throw new Error(response.error.message);
      const result = response.data as {
        event_id?: string; expense_number?: string; action?: 'EDIT' | 'DELETE';
      } | null;
      if (!result?.event_id || result.action !== action) {
        throw new Error('Status koreksi pengeluaran belum pasti. Muat ulang riwayat sebelum mencoba lagi.');
      }
      onSaved({ action, expenseNumber: result.expense_number || mutationNumber });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Perubahan belum dapat dipastikan; periksa riwayat.');
    } finally { setBusy(false); }
  }
  if (action === 'DELETE') {
    return <AlertDialog open onOpenChange={open => { if (!open && !busy) onCancel(); }}>
      <AlertDialogContent className="expense-mutation-dialog max-w-md">
        <AlertDialogHeader>
          <div className="expense-mutation-warning"><AlertTriangle className="size-6"/></div>
          <AlertDialogTitle>Yakin ingin menghapus pengeluaran?</AlertDialogTitle>
          <AlertDialogDescription>
            Pengeluaran <strong>{mutationNumber}</strong> senilai <strong>{rupiah(expense.amount)}</strong> akan dihapus dari sesi kas yang masih OPEN. Salinan historinya tetap dicatat dalam audit.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <label className="expense-mutation-label">Alasan penghapusan (minimal 5 karakter)
          <textarea value={reason} onChange={e => setReason(e.target.value)}
            minLength={5} maxLength={500} rows={3}
            placeholder="Tuliskan alasan pengeluaran harus dihapus"
            disabled={busy} className="expense-mutation-input" />
        </label>
        {error && <p role="alert" className="expense-mutation-error">{error}</p>}
        <AlertDialogFooter>
          <Button variant="outline" disabled={busy} onClick={onCancel}>Batal</Button>
          <Button className="expense-mutation-danger" disabled={!canSubmit} onClick={() => void submit()}>
            <Trash2 className="size-4"/>{busy ? 'Menghapus…' : 'Ya, Hapus Pengeluaran'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>;
  }
  return <div className="expense-mutation-overlay" role="presentation">
    <section role="dialog" aria-modal="true" aria-labelledby="edit-expense-title" className="expense-mutation-dialog w-full max-w-lg">
      <div className="expense-mutation-heading">
        <div><p>OPERASIONAL / KOREKSI PENGELUARAN</p>
          <h2 id="edit-expense-title"><Pencil className="size-5"/> Edit Pengeluaran</h2>
          <span>{mutationNumber}</span>
        </div>
        <Button type="button" size="icon" variant="ghost" disabled={busy} onClick={onCancel} aria-label="Tutup Edit Pengeluaran">
          <X className="size-4"/>
        </Button>
      </div>
      <div className="expense-mutation-fields">
        <label className="expense-mutation-label">Jenis pengeluaran
          <select value={category} disabled={busy} onChange={e => setCategory(e.target.value)} className="expense-mutation-input">
            {[...new Set([expense.category, ...categoryChoices])].map(value=><option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="expense-mutation-label">Keperluan
          <select value={purpose} disabled={busy} onChange={e => setPurpose(e.target.value)} className="expense-mutation-input">
            {[...new Set([initial.keperluan, ...purposeChoices])].filter(Boolean).map(value=><option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="expense-mutation-label">Catatan
          <textarea value={note} disabled={busy} onChange={e => setNote(e.target.value)}
            maxLength={300} rows={2} className="expense-mutation-input" />
        </label>
        <label className="expense-mutation-label">Nominal
          <RupiahInput value={amount} disabled={busy} onChange={setAmount}
            className="expense-mutation-input" />
        </label>
        <div className="expense-mutation-locked">Metode pembayaran: <strong>{expense.method}</strong> — tetap mengikuti pencatatan awal.</div>
        <label className="expense-mutation-label">Alasan perubahan (minimal 5 karakter)
          <textarea value={reason} disabled={busy} onChange={e => setReason(e.target.value)}
            minLength={5} maxLength={500} rows={2} className="expense-mutation-input"
            placeholder="Misalnya: koreksi nominal atau salah penulisan" />
        </label>
      </div>
      {error && <p role="alert" className="expense-mutation-error">{error}</p>}
      <div className="expense-mutation-footer">
        <Button variant="outline" disabled={busy} onClick={onCancel}>Batal</Button>
        <Button disabled={!canSubmit} onClick={() => void submit()}>
          {busy ? 'Menyimpan…' : 'Simpan Perubahan'}
        </Button>
      </div>
    </section>
  </div>;
}
