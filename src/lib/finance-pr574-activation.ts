type Rpc = (name: string, args?: Record<string, unknown>) => Promise<{
  data: { status?: string } | null;
  error: { message: string } | null;
}>;

export async function executePr574Activation(rpc: Rpc) {
  const approvedStatuses = ['APPLIED', 'ALREADY_APPLIED'];
  const schedule = await rpc('apply_finance_percentage_schedule_20261231', {
    _expected_count: 5, _expected_gross: 640000, _expected_commission: 44800,
  });
  if (schedule.error) throw new Error('Jadwal: ' + schedule.error.message);
  if (!approvedStatuses.includes(schedule.data?.status ?? '')) {
    throw new Error('Status jadwal tidak dapat dipastikan. Hubungi Londo.');
  }
  const correction = await rpc('apply_finance_closing_correction_20261230');
  if (correction.error) throw new Error('Jadwal aktif; koreksi belum dikonfirmasi: ' + correction.error.message);
  if (!approvedStatuses.includes(correction.data?.status ?? '')) {
    throw new Error('Status koreksi tidak dapat dipastikan. Hubungi Londo.');
  }
}
