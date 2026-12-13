import type { ReactNode } from 'react';

export const MANAGEMENT_LOGO = 'https://raw.githubusercontent.com/sk25ciwastra-blip/baturaden25-public-assets/a499e6faba2fc19b5c3300361fa4295f7b124558/email/b25-management-clean.png';
export const APP_LOGIN = 'https://app.baturaden25.com/auth';
export const SUPPORT_EMAIL = 'hello@baturaden25.com';
export function B25Email({ title, category, children }: { title: string; category: string; children: ReactNode }) {
  return <html lang="id"><body style={{ margin: 0, backgroundColor: '#F2F5F8', fontFamily: 'Arial, Helvetica, sans-serif', color: '#232830' }}>
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}><tbody><tr><td align="center" style={{ padding: 12 }}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ maxWidth: 560, backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 12 }}><tbody>
        <tr><td align="center" style={{ padding: '18px 12px 16px', borderBottom: '3px solid #018EFD', backgroundColor: '#FFFFFF' }}><img src={MANAGEMENT_LOGO} alt="Baturaden 25 Homestay Management" width={180} height={72} style={{ display: 'block', width: 180, height: 'auto', maxWidth: '100%', backgroundColor: '#FFFFFF', border: 0 }} /></td></tr>
        <tr><td style={{ padding: '24px 20px', fontSize: 15, lineHeight: 1.65 }}>
          <p style={{ margin: '0 0 8px', textAlign: 'center', fontSize: 11, fontWeight: 700, letterSpacing: 1.5, color: '#0066B8' }}>{category}</p>
          <h1 style={{ margin: '0 0 20px', fontSize: 22, lineHeight: 1.3, textAlign: 'center', color: '#111111' }}>{title}</h1>
          {children}
          <p style={{ borderTop: '1px solid #E2E8F0', paddingTop: 16, margin: '20px 0 0', fontSize: 13 }}>Salam hangat,<br /><strong>Manajemen Baturaden 25 Homestay</strong><br /><a href={'mailto:' + SUPPORT_EMAIL} style={{ color: '#0066B8' }}>{SUPPORT_EMAIL}</a></p>
        </td></tr><tr><td align="center" style={{ padding: '16px', backgroundColor: '#F2F5F8', fontSize: 11, lineHeight: 1.5, color: '#626B76' }}>Pesan otomatis dari Baturaden 25 Management. Jangan bagikan password, kode atau tautan autentikasi kepada siapa pun.</td></tr>
      </tbody></table>
    </td></tr></tbody></table>
  </body></html>;
}
export function EmailButton({ href, children }: { href: string; children: ReactNode }) {
  return <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}><tbody><tr><td align="center" style={{ backgroundColor: '#0066B8', borderRadius: 7 }}><a href={href} style={{ display: 'block', padding: 12, textDecoration: 'none', color: '#FFFFFF', fontWeight: 700, fontSize: 14 }}>{children}</a></td></tr></tbody></table>;
}
