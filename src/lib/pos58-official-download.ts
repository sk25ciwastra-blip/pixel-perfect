export function pos58RequestKey(paymentId: string, storage: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage) {
  const id = `b25.pos58.preview.${paymentId.toLowerCase()}`;
  const existing = storage.getItem(id);
  if (existing) return existing;
  const key = crypto.randomUUID();
  storage.setItem(id, key);
  return key;
}

export async function openPos58OfficialPreview(paymentIds: readonly string[]) {
  const [paymentId] = paymentIds;
  if (paymentIds.length !== 1 || !paymentId) throw new Error('Pilih satu pembayaran untuk pratinjau GDI.');
  const requestKey = pos58RequestKey(paymentId);
  const { downloadPos58OfficialPreview } = await import('./pos58-official.functions');
  const result = await downloadPos58OfficialPreview({ data: { paymentId, requestKey } });
  const url = URL.createObjectURL(new Blob([result.contents], { type: 'application/octet-stream' }));
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = `baturaden-struk-preview-${requestKey}.pos58`;
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }
}
