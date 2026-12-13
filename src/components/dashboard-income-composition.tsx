import { rupiah } from "@/lib/data-contoh";
import "./dashboard-panel.css";

export function Donat({ data, totalPemasukan, incomeUnavailable=false, expense }: { data: { label: string; warna: string; nominal: number }[]; totalPemasukan: number; incomeUnavailable?: boolean; expense?: { label: string; amount: number | null; error: boolean; onRetry: () => void } | undefined }) {
  const total = data.reduce((s, d) => s + d.nominal, 0);
  const r = 52;
  const keliling = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="db-analytic-content db-income-composition mt-4 flex min-w-0 flex-1 flex-row items-center gap-4">
      <div className="db-analytic-ring relative shrink-0">
        <svg viewBox="0 0 140 140" className="size-full -rotate-90 drop-shadow-[0_0_14px_oklch(0.76_0.115_82/0.25)]">
          <circle cx="70" cy="70" r={r} fill="none" stroke="var(--secondary)" strokeWidth="18" />
          {!incomeUnavailable && total > 0 && data.map((d) => {
            const panjang = (d.nominal / total) * keliling;
            const el = (
              <circle key={d.label} cx="70" cy="70" r={r} fill="none" stroke={d.warna} strokeWidth="18"
                strokeDasharray={`${panjang} ${keliling - panjang}`} strokeDashoffset={-offset} />
            );
            offset += panjang;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="whitespace-pre-line text-sm font-bold leading-tight tabular-nums text-foreground">{incomeUnavailable ? "—" : rupiah(totalPemasukan).replace(/^Rp\s?/, "Rp\n")}</p>
            <p className="text-[10px] text-muted-foreground">Total</p>
          </div>
        </div>
      </div>
      <div className="db-income-legend w-full min-w-0"><ul className="w-full min-w-0 space-y-2">
        {data.map((d) => (
          <li key={d.label} className="db-income-method grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-2 text-xs">
            <span className="size-3 rounded-full ring-2 ring-background" style={{ backgroundColor: d.warna }} aria-hidden="true" />
            <span className="min-w-0 text-muted-foreground">{d.label}</span>
            <span className="font-semibold tabular-nums">{incomeUnavailable ? "—" : rupiah(d.nominal)}</span>
            <span className="w-8 text-right tabular-nums text-muted-foreground">{incomeUnavailable ? "—" : `${total > 0 ? Math.round((d.nominal / total) * 100) : 0}%`}</span>
          </li>
        ))}
      </ul>
      {expense && <div className="db-income-expense mt-3 border-t border-gold/20 pt-2" aria-label="Ringkasan pengeluaran hari ini" title="Pengeluaran sesuai akses akun; bukan laba atau saldo kas closing.">
        <span className="text-xs text-muted-foreground">{expense.label}</span>
        <strong className="block text-sm font-semibold tabular-nums text-bahaya-foreground">{expense.amount === null ? "—" : "−" + rupiah(expense.amount)}</strong>
        {expense.error && <button type="button" className="text-xs text-bahaya-foreground underline" onClick={expense.onRetry} aria-label="Pengeluaran belum dapat dimuat. Muat ulang">Muat ulang</button>}
      </div>}
      </div>
    </div>
  );
}

