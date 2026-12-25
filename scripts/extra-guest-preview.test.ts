import { describe, it, expect } from 'vitest';
import { isPreviewHost, extraGuestAktif, featureGateOn } from '../src/lib/feature-flags';

describe('Extra Guest: preview dan host yang disetujui Owner', () => {
  const hostProduksi = 'pixel-perfect-homestay-hub.lovable.app';

  it('alamat LIVE operasional yang disetujui Owner ON, termasuk domain utama', () => {
    expect(extraGuestAktif(hostProduksi, false, '')).toBe(true);
    expect(extraGuestAktif('app.baturaden25.com', false, '')).toBe(true);
    expect(extraGuestAktif('APP.BATURADEN25.COM', false, '')).toBe(true);
  });

  it('domain lain atau mirip tetap OFF tanpa allowlist Owner', () => {
    expect(extraGuestAktif('baturaden25.com', true, '')).toBe(false);
    expect(extraGuestAktif('evil.app.baturaden25.com', true, '')).toBe(false);
    expect(extraGuestAktif('app.baturaden25.com.evil.com', true, '')).toBe(false);
    expect(extraGuestAktif('project--017f6e78-15f2-4d07-a38c-87cb185279bf.lovable.app', true, '')).toBe(false);
  });

  it('host produksi persis yang disetujui Owner dapat ON saat tiga gate siap', () => {
    const hostLain = 'homestay.example';
    expect(extraGuestAktif(hostLain, featureGateOn('true', 'true', 'true'), hostLain)).toBe(true);
    expect(extraGuestAktif(hostLain, featureGateOn('true', 'true', undefined), hostLain)).toBe(false);
    expect(extraGuestAktif(hostLain, false, hostLain)).toBe(false);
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
