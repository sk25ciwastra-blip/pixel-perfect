import { describe, it, expect } from 'vitest';
import { isPreviewHost, extraGuestAktif, featureGateOn } from '../src/lib/feature-flags';

describe('Extra Guest: preview dan host yang disetujui Owner', () => {
  const hostProduksi = 'pixel-perfect-homestay-hub.lovable.app';

  it('host produksi tetap OFF tanpa allowlist Owner', () => {
    expect(extraGuestAktif(hostProduksi, true, '')).toBe(false);
    expect(extraGuestAktif('project--017f6e78-15f2-4d07-a38c-87cb185279bf.lovable.app', true, '')).toBe(false);
  });

  it('host produksi persis yang disetujui Owner dapat ON saat tiga gate siap', () => {
    expect(extraGuestAktif(hostProduksi, featureGateOn('true', 'true', 'true'), hostProduksi)).toBe(true);
    expect(extraGuestAktif(hostProduksi, featureGateOn('true', 'true', undefined), hostProduksi)).toBe(false);
    expect(extraGuestAktif(hostProduksi, false, hostProduksi)).toBe(false);
  });

  it('allowlist tidak membolehkan host lain atau suffix palsu', () => {
    expect(extraGuestAktif('example.lovable.app', true, hostProduksi)).toBe(false);
    expect(extraGuestAktif('evil.pixel-perfect-homestay-hub.lovable.app', true, hostProduksi)).toBe(false);
    expect(extraGuestAktif('pixel-perfect-homestay-hub.lovable.app.evil.com', true, hostProduksi)).toBe(false);
  });

  it('preview host + tiga flag true tetap ON', () => {
    expect(extraGuestAktif('id-preview--017f6e78-15f2-4d07-a38c-87cb185279bf.lovable.app', featureGateOn('true', 'true', 'true'), '')).toBe(true);
    expect(isPreviewHost('id-preview-6--017f6e78-15f2-4d07-a38c-87cb185279bf.lovable.app')).toBe(true);
  });

  it('satu flag hilang membuat preview OFF', () => {
    expect(extraGuestAktif('id-preview--x.lovable.app', featureGateOn('true', 'true', undefined), '')).toBe(false);
  });
});
