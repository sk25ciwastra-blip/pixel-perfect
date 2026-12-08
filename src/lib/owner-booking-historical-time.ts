/** Convert an entered WIB datetime-local to an exact UTC instant.
 * Must not depend on device timezone and must reject normalized/invalid days. */
export function parseOwnerActualWib(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const d = new Date(value + ':00+07:00');
  if (!Number.isFinite(d.getTime())) return null;
  const parsed = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(d).replace(' ', 'T');
  return parsed === value ? d.toISOString() : null;
}
