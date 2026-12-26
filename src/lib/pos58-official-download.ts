export function pos58RequestKey(paymentId: string, storage: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage) {
  const id = `b25.pos58.preview.${paymentId.toLowerCase()}`;
  const existing = storage.getItem(id);
  if (existing) return existing;
  const key = crypto.randomUUID();
  storage.setItem(id, key);
  return key;
}

export type Pos58ExpectedCharge = { kind: 'extra_guest' | 'extend' | 'overtime'; amount: number };

export function pos58GdiRoute(): 'physical' | 'preview' | null {
  return import.meta.env['VITE_POS58_OFFICIAL_PHYSICAL_ENABLED'] === 'true' ? 'physical'
    : import.meta.env['VITE_POS58_OFFICIAL_PREVIEW_ENABLED'] === 'true' ? 'preview' : null;
}

// Cross-check the immutable signed response before any file is written. Windows
// independently verifies the RSA signature, terminal, expiry and package schema.
// Never use caller amounts to construct printable financial information.
function assertChargePackages(packages: {paymentId: string; contents: string}[], expected: Pos58ExpectedCharge, mode: 'preview' | 'physical') {
  let total = 0;
  let transaction: string | undefined;
  for (const item of packages) {
    const [marker, encoded, signature, ...extra] = item.contents.split('.');
    if (marker !== (mode === 'physical' ? 'B25POS58P1' : 'B25POS58O1') || !encoded || !signature || extra.length) throw new Error('Paket biaya POS58 tidak sah.');
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded), c => c.charCodeAt(0))));
    const payment = data.current_payment;
    if (data.layout !== 'compact_charge' || data.payment_id !== item.paymentId.toLowerCase()
        || payment?.charge_kind !== expected.kind || !Number.isSafeInteger(payment.amount) || payment.amount <= 0
        || typeof data.transaction_number !== 'string' || !data.transaction_number
        || (transaction !== undefined && transaction !== data.transaction_number)) {
      throw new Error('Snapshot pembayaran tambahan tidak sesuai. Tidak ada paket yang dikirim.');
    }
    transaction = data.transaction_number;
    const parts=data.payment_components;
    const groupTotal=Array.isArray(parts)?parts.reduce((sum:number,p:{amount:number})=>sum+p.amount,0):payment.amount;
    if(!Number.isSafeInteger(groupTotal)||groupTotal<=0)throw Error('Nominal pembayaran gabungan tidak valid.');
    total += groupTotal;
  }
  if (!Number.isSafeInteger(expected.amount) || expected.amount <= 0 || total !== expected.amount) {
    throw new Error('Nominal snapshot pembayaran tambahan tidak sesuai. Tidak ada paket yang dikirim.');
  }
}

type InboxHandle = {
  getFileHandle(name: string, options: { create: true }): Promise<{
    createWritable(): Promise<{ write(value: string): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>;
  }>;
};
// A normal browser download does not require directory access. Preserve the
// same package name, signing contract and request key used by the GDI watcher.
// No local executable, network listener, or browser print fallback.
function physicalDownloadInbox(): InboxHandle {
  return {
    async getFileHandle(name) {
      if (!/^baturaden-struk-resmi-[0-9a-f-]{36}\.pos58$/i.test(name)) {
        throw new Error('Nama paket cetak resmi tidak valid.');
      }
      return {
        async createWritable() {
          let payload: string | undefined;
          let closed = false;
          return {
            async write(value) {
              if (closed || typeof value !== 'string' || !value.startsWith('B25POS58P1.') || value.length > 16000) {
                throw new Error('Paket cetak resmi tidak valid.');
              }
              payload = value;
            },
            async close() {
              if (closed || !payload) throw new Error('Paket cetak belum lengkap.');
              closed = true;
              const url = URL.createObjectURL(new Blob([payload], {type: 'application/octet-stream'}));
              const link = document.createElement('a');
              try {
                link.href = url;
                link.download = name;
                link.style.display = 'none';
                document.body.appendChild(link);
                link.click();
              } finally {
                link.remove();
                // Chromium consumes the Blob asynchronously. Do not revoke
                // immediately or claim that the file reached the printer.
                window.setTimeout(() => URL.revokeObjectURL(url), 60000);
                payload = undefined;
              }
            },
            async abort() { closed = true; payload = undefined; },
          };
        },
      };
    },
  };
}

let inbox: InboxHandle | undefined;
let selecting: Promise<InboxHandle> | undefined;

// Invoke before the first await in the user gesture. No local network port,
// browser-to-shell handler, or automatic fallback to the browser spooler.
export function selectPos58Inbox() {
  if (pos58GdiRoute() === 'physical') return Promise.resolve(physicalDownloadInbox());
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

// One confirmation must never be split into several official receipts.
const singleReceiptPending='Struk gabungan 58 mm menunggu aktivasi Owner. Gunakan PDF A5; jangan ulangi pembayaran.';
export async function receiptGroupsForPayments(paymentIds:readonly string[]){
  if(paymentIds.length<1||paymentIds.length>100||new Set(paymentIds).size!==paymentIds.length)throw Error('Pilih pembayaran berbeda untuk bukti resmi.');
  const {listReceiptPaymentGroups}=await import('./receipt-payment-groups.functions');
  return listReceiptPaymentGroups({data:{paymentIds:[...paymentIds]}});
}
export async function openPos58OfficialPreview(paymentIds: readonly string[], folder: InboxHandle, expected?: Pos58ExpectedCharge, requireSingle = false) {
  const groups=await receiptGroupsForPayments(paymentIds);
  if(requireSingle&&groups.length!==1)throw Error(singleReceiptPending);
  const { downloadPos58OfficialPreview } = await import('./pos58-official.functions');
  const packages = await Promise.all(groups.map(async group => {
    const paymentId=group.anchor;
    const requestKey = pos58RequestKey(paymentId);
    const result = await downloadPos58OfficialPreview({ data: { paymentId, requestKey, groupPaymentIds:group.paymentIds, ...(expected ? {layout: 'compact_charge' as const} : {}) } });
    return { requestKey, paymentId, contents: result.contents };
  }));
  if (expected) assertChargePackages(packages, expected, 'preview');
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
// Retain the same key after uncertain delivery or an expired signed package.
// A deliberate retry in the same tab may renew the signature/expiry for the
// same request. Windows still rejects duplicate or out-of-order submissions.
export function hasPos58PhysicalRequest(paymentId: string, storage: Pick<Storage, 'getItem'> = sessionStorage) {
  return Boolean(storage.getItem(`b25.pos58.physical.${paymentId.toLowerCase()}`));
}

export function pos58PhysicalRequestKey(paymentId: string, storage: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage) {
  const id = `b25.pos58.physical.${paymentId.toLowerCase()}`;
  const existing = storage.getItem(id);
  if (existing) return existing;
  const key = crypto.randomUUID();
  storage.setItem(id, key);
  return key;
}

type ReceiptGroups = Awaited<ReturnType<typeof receiptGroupsForPayments>>;

async function physicalReceiptGroups(paymentIds: readonly string[], requireSingle: boolean) {
  const groups=await receiptGroupsForPayments(paymentIds);
  if(requireSingle&&groups.length!==1)throw Error(singleReceiptPending);
  if(!groups.length)throw Error('Kelompok pembayaran tidak tersedia.');
  return groups;
}

// Check canonical anchors, not the caller's raw payment IDs. A split payment
// can refer to the same signed receipt from different entry points.
export async function hasPos58PhysicalRequests(paymentIds: readonly string[], requireSingle = false) {
  const groups=await physicalReceiptGroups(paymentIds,requireSingle);
  return groups.some(group=>hasPos58PhysicalRequest(group.anchor));
}

// Explicit copies are separate from retries. Issue one new request per
// canonical receipt group, never one per payment component. A failed delivery
// leaves the new keys available for the next ordinary retry.
export async function openPos58OfficialCopies(paymentIds: readonly string[], folder: InboxHandle, confirmed: boolean, expected?: Pos58ExpectedCharge, requireSingle = false) {
  if (!confirmed) throw new Error('Konfirmasi hasil fisik dan antrean sebelum mencetak salinan.');
  const groups=await physicalReceiptGroups(paymentIds,requireSingle);
  const anchors=groups.map(group=>group.anchor.toLowerCase());
  if(new Set(anchors).size!==anchors.length || anchors.some(id=>! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
    throw Error('ID kelompok pembayaran tidak valid.');
  }
  for(const anchor of anchors) sessionStorage.setItem('b25.pos58.physical.'+anchor,crypto.randomUUID());
  await downloadPhysicalGroups(groups,folder,expected);
}

// Compatibility for existing single-payment callers.
export async function openPos58OfficialCopy(paymentId: string, folder: InboxHandle, confirmed: boolean) {
  return openPos58OfficialCopies([paymentId],folder,confirmed,undefined,true);
}

export async function openPos58OfficialPrint(paymentIds: readonly string[], folder: InboxHandle, expected?: Pos58ExpectedCharge, requireSingle = false) {
  const groups=await physicalReceiptGroups(paymentIds,requireSingle);
  await downloadPhysicalGroups(groups,folder,expected);
}

async function downloadPhysicalGroups(groups: ReceiptGroups,folder: InboxHandle,expected?: Pos58ExpectedCharge) {
  const { downloadPos58OfficialPhysical } = await import('./pos58-official.functions');
  const packages = await Promise.all(groups.map(async group => {
    const paymentId=group.anchor;
    const requestKey = pos58PhysicalRequestKey(paymentId);
    const result = await downloadPos58OfficialPhysical({ data: { paymentId, requestKey, groupPaymentIds:group.paymentIds, ...(expected ? {layout: 'compact_charge' as const} : {}) } });
    return { requestKey, paymentId, contents: result.contents };
  }));
  if (expected) assertChargePackages(packages, expected, 'physical');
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
