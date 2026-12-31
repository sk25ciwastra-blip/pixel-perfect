import { FinancePr574Activation } from '@/components/finance-pr574-activation';
import { PremiumSelect } from '@/components/premium-select';
import { RupiahInput } from '@/components/rupiah-input';
import { createFileRoute } from '@tanstack/react-router';
import { SubPengaturan } from '@/components/pengaturan-sub';
import { useEffect, useState } from 'react';
import { Settings2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ActionResultDialog, type ActionResultState } from '@/components/action-result-dialog';
import { resolveFinanceSettingsOutcome, type FinanceSaveActionResult } from '@/lib/finance-settings-outcome';
import { matchesPersistedFinanceSettings, type RequestedFinanceSettings } from '@/lib/finance-settings-readback';
import { supabase } from '@/integrations/supabase/client';
import { Kerangka } from '@/components/kerangka';
import { rpc, useTable } from '@/lib/data-live';
import { usePeran } from '@/lib/peran';
import { meta } from '@/lib/meta';

export const Route = createFileRoute('/pengaturan-keuangan')({
  head: () => meta('Minimum DP & Komisi', 'Pengaturan minimum DP dan komisi Baturaden 25 Homestay.'),
  component: HalamanPengaturanKeuangan,
});

function angka(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

// Owner finance settings moved from Keuangan; same RPCs and Owner-only gate.
function HalamanPengaturanKeuangan() {
  const { posisiKode, training } = usePeran();
  const isOwner = posisiKode === 'owner' && !training.is_training;
  const commissionConfigs = useTable('finance_commission_configs', isOwner);
  const financeSettings = useTable('finance_settings', isOwner);
  const [busy, setBusy] = useState(false);
  const [actionResult, setActionResult] = useState<ActionResultState | null>(null);
  const [minimumDpMode, setMinimumDpMode] = useState('AMOUNT');
  const [minimumDpValue, setMinimumDpValue] = useState('0');
  const [commissionMode, setCommissionMode] = useState('PERCENTAGE');
  const [commissionRate, setCommissionRate] = useState('8');
  const [perRoomAmount, setPerRoomAmount] = useState('0');

  useEffect(() => {
    const setting = financeSettings.rows[0];
    const config = commissionConfigs.rows.filter(row=>new Date(row.effective_from).getTime() <= Date.now()).sort((a, b) => new Date(b.effective_from).getTime() - new Date(a.effective_from).getTime())[0];
    if (setting) { setMinimumDpMode(setting.minimum_dp_mode); setMinimumDpValue(String(setting.minimum_dp_value)); }
    if (config) { setCommissionMode(config.mode); setCommissionRate(String(config.rate)); setPerRoomAmount(String(config.per_room_amount)); }
  }, [commissionConfigs.rows, financeSettings.rows]);

  async function run(
    action: () => Promise<FinanceSaveActionResult>,
    successLabel: string,
    requested: RequestedFinanceSettings,
  ) {
    if (!isOwner || busy) return;
    setBusy(true);
    setActionResult(null);
    try {
      // The real RPC sequence and validation remain in the unchanged save callback.
      // Resolve only its feedback, then re-read both sources exactly once.
      const result = await resolveFinanceSettingsOutcome({
        action,
        refreshFinance: () => financeSettings.refresh({ throwOnError: true }),
        refreshCommission: () => commissionConfigs.refresh({ throwOnError: true }),
        successLabel,
        verifyPersisted: async () => {
          // Independent read-only checks: a successful refresh does not prove that
          // the stored values match the exact configuration the Owner submitted.
          const [financeRead, commissionRead] = await Promise.all([
            supabase.from('finance_settings')
              .select('minimum_dp_mode, minimum_dp_value').limit(1),
            supabase.from('finance_commission_configs')
              .select('mode, rate, per_room_amount')
              .lte('effective_from', new Date().toISOString())
              .order('effective_from', { ascending: false }).limit(1),
          ]);
          if (financeRead.error || commissionRead.error) {
            throw new Error('Finance readback could not be confirmed');
          }
          return matchesPersistedFinanceSettings(
            requested,
            financeRead.data?.[0],
            commissionRead.data?.[0],
          );
        },
      });
      setActionResult(result);
    } finally {
      setBusy(false);
    }
  }

  if (!isOwner) {
    return <Kerangka judul="Pengaturan Keuangan"><SubPengaturan><p className="panel-mewah p-5 text-sm text-muted-foreground">Halaman ini khusus Owner.</p></SubPengaturan></Kerangka>;
  }

  return (
    <Kerangka judul="Minimum DP & Komisi" keterangan="Pengaturan keuangan Owner Baturaden 25 Homestay.">
      <SubPengaturan>
        <FinancePr574Activation onActivated={() => commissionConfigs.refresh({ throwOnError: true })} />
        <section className="panel-mewah mx-auto max-w-2xl p-5 sm:p-7" aria-labelledby="judul-minimum-dp">
          <div className="mb-5 flex items-start gap-3">
            <span className="ikon-bulat flex size-11 shrink-0 items-center justify-center text-gold"><Settings2 size={22} aria-hidden="true" /></span>
            <div>
              <h1 id="judul-minimum-dp" className="font-serif text-xl font-bold">Minimum DP & Komisi</h1>
              <p className="mt-1 text-sm text-muted-foreground">Ketentuan pembayaran awal reservasi dan perhitungan komisi karyawan.</p>
            </div>
          </div>
          {(financeSettings.loading || commissionConfigs.loading) && <p role="status" className="mb-3 text-sm">Memuat pengaturan keuangan…</p>}
          {(financeSettings.error || commissionConfigs.error) && <p role="alert" className="mb-3 text-sm text-destructive">{financeSettings.error || commissionConfigs.error}</p>}
          <div className="space-y-4">
            <label className="block text-sm font-semibold">Ketentuan minimum DP
              <PremiumSelect aria-label="Mode minimum DP" value={minimumDpMode} onChange={e => setMinimumDpMode(e.target.value)} className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background/70 px-3 text-sm">
                <option value="AMOUNT">Minimum nominal</option><option value="PERCENTAGE">Minimum persentase</option>
              </PremiumSelect>
            </label>
            <label className="block text-sm font-semibold">Nilai minimum DP {minimumDpMode === 'PERCENTAGE' ? '(%)' : '(Rp)'}
              {minimumDpMode === 'PERCENTAGE' ? (
                <input value={minimumDpValue} onChange={e => setMinimumDpValue(e.target.value)} type="number" min="0" step="0.01" className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background/70 px-3 text-sm" />
              ) : (
                <RupiahInput value={minimumDpValue} onChange={setMinimumDpValue} min="0" className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background/70 px-3 text-sm" />
              )}
            </label>
            <div className="h-px bg-gold/20" />
            <label className="block text-sm font-semibold">Ketentuan komisi
              <PremiumSelect aria-label="Mode komisi" value={commissionMode} onChange={e => setCommissionMode(e.target.value)} className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background/70 px-3 text-sm">
                <option value="OFF">Komisi OFF</option><option value="PERCENTAGE">Persentase</option><option value="PER_ROOM">Per kamar</option>
              </PremiumSelect>
            </label>
            {commissionMode === 'PERCENTAGE' && <label className="block text-sm font-semibold">Tarif komisi (%)
              <input value={commissionRate} onChange={e => setCommissionRate(e.target.value)} type="number" min="0" max="100" step="0.01" className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background/70 px-3 text-sm" />
            </label>}
            {commissionMode === 'PER_ROOM' && <label className="block text-sm font-semibold">Nominal komisi per kamar (Rp)
              <RupiahInput value={perRoomAmount} onChange={setPerRoomAmount} min="0" className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background/70 px-3 text-sm" />
            </label>}
            <p className="flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-gold" />Perubahan mengikuti aturan backend resmi dan tidak mengubah transaksi yang telah ditutup.</p>
            <Button className="w-full" disabled={busy || financeSettings.loading || commissionConfigs.loading || !!financeSettings.error || !!commissionConfigs.error} onClick={() => void run(async () => {
              const dp = Number(minimumDpValue);
              const rate = Number(commissionRate);
              const roomAmount = Number(perRoomAmount);
              if (!Number.isFinite(dp) || dp < 0 || (minimumDpMode === 'PERCENTAGE' && dp > 100)) return { error: { message: 'Nilai DP tidak valid.' }, validationError: 'Nilai DP tidak valid.' };
              if (commissionMode === 'PERCENTAGE' && (!Number.isFinite(rate) || rate < 0 || rate > 100)) return { error: { message: 'Persentase komisi harus 0–100.' }, validationError: 'Persentase komisi harus 0–100.' };
              if (commissionMode === 'PER_ROOM' && (!Number.isFinite(roomAmount) || roomAmount < 0)) return { error: { message: 'Nominal per kamar tidak valid.' }, validationError: 'Nominal per kamar tidak valid.' };
              const first = await rpc('set_finance_settings', { _minimum_dp_mode: minimumDpMode, _minimum_dp_value: dp });
              if (first.error) return { error: first.error };
              const second = await rpc('set_finance_commission_config', { _mode: commissionMode, _rate: angka(commissionRate), _per_room_amount: angka(perRoomAmount) });
              return { error: second.error, partial: Boolean(second.error) };
            }, 'Minimum DP dan komisi berhasil disimpan', {
              minimumDpMode,
              minimumDpValue: Number(minimumDpValue),
              commissionMode,
              commissionRate: angka(commissionRate),
              perRoomAmount: angka(perRoomAmount),
            })}>
              {busy ? 'Menyimpan…' : 'Simpan Konfigurasi'}
            </Button>
          </div>
        </section>
        <ActionResultDialog result={actionResult} onClose={() => setActionResult(null)} />
      </SubPengaturan>
    </Kerangka>
  );
}
