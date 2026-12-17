import type { ConfirmationFontBytes, ConfirmationFontUrls } from './payment-confirmation-pdf';
import { CONFIRMATION_FONTS, CONFIRMATION_LOGO } from './payment-confirmation-pdf';

export type ConfirmationPdfAssets = {
  logoPng: Uint8Array;
  /** Premium typography is optional: pdf-lib has built-in, locally embedded fallback fonts. */
  fontBytes?: ConfirmationFontBytes;
};

/** A CDN/PWA can return its HTML app shell with HTTP 200 for a missing font.
 * Never attempt to embed those bytes as a TTF. Only accept real SFNT fonts. */
export function isConfirmationFontFile(bytes: Uint8Array): boolean {
  if (bytes.length < 32) return false;
  const tag = Array.from(bytes.slice(0, 4));
  return (tag[0] === 0 && tag[1] === 1 && tag[2] === 0 && tag[3] === 0) ||
    (tag[0] === 79 && tag[1] === 84 && tag[2] === 84 && tag[3] === 79) || // OTTO
    (tag[0] === 116 && tag[1] === 114 && tag[2] === 117 && tag[3] === 101); // true
}

/** Only public, static brand assets are cached: never guest, payment or ledger data.
 * A missing/broken premium font MUST NOT prevent a legitimate Check-in receipt:
 * use the PDF generator's existing StandardFonts fallback for both PDF and JPG.
 * Failed font downloads are not cached; a later click may recover full typography. */
export function createPaymentConfirmationAssetLoader(
  logoUrl: string,
  fontUrls: ConfirmationFontUrls,
  fetchAsset: (url: string, errorText: string) => Promise<Uint8Array>,
) {
  let pending: Promise<ConfirmationPdfAssets> | null = null;
  return function getAssets(): Promise<ConfirmationPdfAssets> {
    if (!pending) {
      const fonts = Object.entries(fontUrls) as [keyof ConfirmationFontBytes, string][];
      pending = Promise.all([
        fetchAsset(logoUrl, 'Logo resmi PDF tidak tersedia.'),
        Promise.allSettled(fonts.map(([, url]) => fetchAsset(url, 'Font PDF tidak tersedia.'))),
      ]).then(([logoPng, fontResults]) => {
        if (fontResults.some((result,index) => result.status !== 'fulfilled' && !fonts[index]![0].startsWith('terms'))) {
          // Don't leave the logo and usable PDF blocked by a single missing font.
          // Do not cache the fallback, so subsequent downloads retry the real fonts.
          pending = null;
          return { logoPng };
        }
        if(fontResults.some(result=>result.status!=='fulfilled'))pending=null; // retry optional typography next time
        return {
          logoPng,
          fontBytes: Object.fromEntries(fonts.flatMap(([name],index)=>{
            const result=fontResults[index];return result?.status==='fulfilled'?[[name,result.value]]:[];
          })) as ConfirmationFontBytes,
        };
      }).catch(error => {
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
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (url.endsWith('.ttf') && !isConfirmationFontFile(bytes)) {
    throw new Error(errorText);
  }
  // A missing logo must fail rather than issue an unbranded official receipt.
  if (url.endsWith('.png') && !(bytes.length > 8 &&
      bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71)) {
    throw new Error(errorText);
  }
  return bytes;
}

export const loadConfirmationPdfAssets = createPaymentConfirmationAssetLoader(
  CONFIRMATION_LOGO, CONFIRMATION_FONTS, fetchOfficialAsset,
);
