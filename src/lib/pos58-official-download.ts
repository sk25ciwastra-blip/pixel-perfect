export function pos58RequestKey(paymentId: string, storage: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage) {
  const id = `b25.pos58.preview.${paymentId.toLowerCase()}`;
  const existing = storage.getItem(id);
  if (existing) return existing;
  const key = crypto.randomUUID();
  storage.setItem(id, key);
  return key;
}

type InboxHandle = {
  getFileHandle(name: string, options: { create: true }): Promise<{
    createWritable(): Promise<{ write(value: string): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>;
  }>;
};
let inbox: InboxHandle | undefined;
let selecting: Promise<InboxHandle> | undefined;

// Invoke before the first await in the user gesture. No local network port,
// browser-to-shell handler, or automatic fallback to the browser spooler.
export function selectPos58Inbox() {
  if (inbox) return Promise.resolve(inbox);
  if (selecting) return selecting;
  const picker = (window as Window & {
    showDirectoryPicker?: (options: { id: string; mode: 'readwrite' }) => Promise<InboxHandle>;
  }).showDirectoryPicker;
  if (!picker) throw new Error('Browser ini tidak mendukung penyerahan paket POS58 melalui folder.');
  selecting = picker.call(window, { id: 'baturaden-pos58-inbox', mode: 'readwrite' })
    .then(handle => { inbox = handle; return handle; })
    .finally(() => { selecting = undefined; });
  return selecting;
}

export async function openPos58OfficialPreview(paymentIds: readonly string[], folder: InboxHandle) {
  if (paymentIds.length < 1 || paymentIds.length > 2 || new Set(paymentIds).size !== paymentIds.length) {
    throw new Error('Pilih satu atau dua pembayaran berbeda untuk pratinjau GDI.');
  }
  const { downloadPos58OfficialPreview } = await import('./pos58-official.functions');
  const packages = await Promise.all(paymentIds.map(async paymentId => {
    const requestKey = pos58RequestKey(paymentId);
    const result = await downloadPos58OfficialPreview({ data: { paymentId, requestKey } });
    return { requestKey, contents: result.contents };
  }));
  for (const item of packages) {
    if (!/^[0-9a-f-]{36}$/i.test(item.requestKey)) throw new Error('ID permintaan lokal tidak valid.');
    const file = await folder.getFileHandle(`baturaden-struk-preview-${item.requestKey}.pos58`, { create: true });
    const writer = await file.createWritable();
    try {
      await writer.write(item.contents);
      await writer.close();
    } catch {
      await writer.abort().catch(() => {});
      inbox = undefined;
      throw new Error('Penyerahan lokal tidak pasti. Periksa Pendamping sebelum mencoba kembali.');
    }
  }
}


// Physical permission is a separate signed server contract, never a preview file.
// Retain the same key after uncertain delivery; do not allocate a new request.
export function pos58PhysicalRequestKey(paymentId: string, storage: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage) {
  const id = `b25.pos58.physical.${paymentId.toLowerCase()}`;
  const existing = storage.getItem(id);
  if (existing) return existing;
  const key = crypto.randomUUID();
  storage.setItem(id, key);
  return key;
}

export async function openPos58OfficialPrint(paymentIds: readonly string[], folder: InboxHandle) {
  if (paymentIds.length < 1 || paymentIds.length > 2 || new Set(paymentIds).size !== paymentIds.length) {
    throw new Error('Pilih satu atau dua pembayaran berbeda untuk cetak resmi.');
  }
  const { downloadPos58OfficialPhysical } = await import('./pos58-official.functions');
  const packages = await Promise.all(paymentIds.map(async paymentId => {
    const requestKey = pos58PhysicalRequestKey(paymentId);
    const result = await downloadPos58OfficialPhysical({ data: { paymentId, requestKey } });
    return { requestKey, contents: result.contents };
  }));
  for (const item of packages) {
    if (!/^[0-9a-f-]{36}$/i.test(item.requestKey)) throw new Error('ID cetak lokal tidak valid.');
    const file = await folder.getFileHandle(`baturaden-struk-resmi-${item.requestKey}.pos58`, { create: true });
    const writer = await file.createWritable();
    try {
      await writer.write(item.contents);
      await writer.close();
    } catch {
      await writer.abort().catch(() => {});
      inbox = undefined;
      throw new Error('Status pengiriman ke Pendamping belum pasti. Jangan cetak ulang otomatis.');
    }
  }
}
