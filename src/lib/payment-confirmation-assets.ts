import type { ConfirmationFontBytes } from './payment-confirmation-pdf';
import { CONFIRMATION_FONTS, CONFIRMATION_LOGO } from './payment-confirmation-pdf';

export type ConfirmationPdfAssets = {
  logoPng: Uint8Array;
  fontBytes: ConfirmationFontBytes;
};

/** Only public, static brand assets are cached: never guest, payment or ledger data.
 * Failed asset fetches are not cached, so a later click can safely retry. */
export function createPaymentConfirmationAssetLoader(
  logoUrl: string,
  fontUrls: Record<keyof ConfirmationFontBytes, string>,
  fetchAsset: (url: string, errorText: string) => Promise<Uint8Array>,
) {
  let pending: Promise<ConfirmationPdfAssets> | null = null;
  return function getAssets(): Promise<ConfirmationPdfAssets> {
    if (!pending) {
      const fonts = Object.entries(fontUrls) as [keyof ConfirmationFontBytes, string][];
      pending = Promise.all([
        fetchAsset(logoUrl, 'Logo resmi PDF tidak tersedia.'),
        ...fonts.map(([, url]) => fetchAsset(url, 'Font PDF tidak tersedia.')),
      ]).then(([logoPng, ...fontBuffers]) => ({
        logoPng,
        fontBytes: Object.fromEntries(
          fonts.map(([name], index) => [name, fontBuffers[index]!]),
        ) as ConfirmationFontBytes,
      })).catch(error => {
        pending = null;
        throw error;
      });
    }
    return pending;
  };
}

async function fetchOfficialAsset(url: string, errorText: string): Promise<Uint8Array> {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(errorText);
  return new Uint8Array(await response.arrayBuffer());
}

export const loadConfirmationPdfAssets = createPaymentConfirmationAssetLoader(
  CONFIRMATION_LOGO, CONFIRMATION_FONTS, fetchOfficialAsset,
);
