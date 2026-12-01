import { rpc } from '@/lib/data-live';
import { validasiTargetOmzet, type TargetOmzetTahapan } from '@/lib/target-omzet';

export type SharedTurnover = TargetOmzetTahapan & {
  configured: boolean;
  realisasi: number;
  periode: string;
};

export async function readSharedTurnover(): Promise<SharedTurnover> {
  const { data, error } = await rpc('read_dashboard_turnover');
  if (error) throw new Error(error.message);
  if (!data || typeof data !== 'object') throw new Error('Ringkasan omzet belum tersedia');
  const d = data as Record<string, unknown>;
  const standard = Number(d['standard']);
  const bonus = Number(d['bonus']);
  const realisasi = Number(d['realisasi']);
  const configured = d['configured'] === true;
  if (!Number.isFinite(realisasi) || realisasi < 0 ||
      (configured && validasiTargetOmzet(standard, bonus) !== null)) {
    throw new Error('Data target omzet belum valid');
  }
  return { standard: configured ? standard : 0, bonus: configured ? bonus : 0,
    configured, realisasi, periode: String(d['periode'] ?? '') };
}

export async function saveSharedTurnover(target: TargetOmzetTahapan) {
  const invalid = validasiTargetOmzet(target.standard, target.bonus);
  if (invalid) throw new Error(invalid);
  const { data, error } = await rpc('save_dashboard_turnover', {
    _standard: target.standard, _bonus: target.bonus,
  });
  if (error) throw new Error(error.message);
  if (Number(data?.standard) !== target.standard || Number(data?.bonus) !== target.bonus) {
    throw new Error('Sistem belum mengonfirmasi penyimpanan target');
  }
  return target;
}
