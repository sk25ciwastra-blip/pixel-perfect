import type { ReactNode } from 'react';
import { Check, FileText } from 'lucide-react';
import logoPopup from '@/assets/logo-popup-wordmark.png.asset.json';
import '@/components/check-in-berhasil.css';

// Presentation only: use persisted results supplied by the caller.
export function PopupResultHeader({title, subtitle, number, titleId, heading, description}: {
  title: string; subtitle: string; number: string; titleId?: string; heading?: ReactNode; description?: ReactNode;
}) {
  return <>
      <div className="cib-logo">
        <img src={logoPopup.url} alt="Baturaden 25 Homestay" />
        <div className="cib-manajemen" aria-hidden="true"><span /><b>MANAGEMENT</b><span /></div>
      </div>
      <div className="cib-check-wrap"><svg className="cib-rays" viewBox="0 0 26 50" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M16 3l8 7M2 20l12 3M1 32l13-3M15 44l8-8" /></svg><span className="cib-check"><Check /></span><svg className="cib-rays" viewBox="0 0 26 50" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M16 3l8 7M2 20l12 3M1 32l13-3M15 44l8-8" /></svg></div>
      {heading ?? <h2 id={titleId}>{title}</h2>}{description ?? <p className="cib-subtitle">{subtitle}</p>}
      {number && <div className="cib-number"><FileText />{number}</div>}
  </>;
}
