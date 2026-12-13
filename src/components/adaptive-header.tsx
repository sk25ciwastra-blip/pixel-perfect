import type { ReactNode } from 'react';
import { Bell, BellRing, ChevronDown } from 'lucide-react';
import logoBaturaden from '@/assets/logo-baturaden-25.png.asset.json';
import './adaptive-header.css';

/** Presentation only. All session, role and notification state stays with existing callers. */
export function MobileHeaderBrand() {
  return <div className="b25-header-brand">
    <img src={logoBaturaden.url} alt="Baturaden 25 Homestay" width={900} height={287} className="b25-header-logo" />
    <span className="b25-header-brand-caption"><span aria-hidden="true"/>MANAJEMEN<span aria-hidden="true"/></span>
  </div>;
}

export function AdaptiveMobileHeader({children}:{children:ReactNode}) {
  return <header className="b25-global-mobile-header sticky top-0 z-20 border-b border-gold/20 bg-navy-deep/90 text-foreground backdrop-blur lg:hidden">
    <MobileHeaderBrand />
    {children}
  </header>;
}

export function HeaderActions({compact=false,children}:{compact?:boolean;children:ReactNode}) {
  return <div className={`b25-header-actions ${compact?'b25-header-actions-compact':''} flex shrink-0 items-center`}>{children}</div>;
}

export function HeaderProfileButton({compact=false,expanded,onClick,avatar,name,position}:{
  compact?:boolean;expanded:boolean;onClick:()=>void;avatar:ReactNode;name:string;position:string;
}) {
  return <button type="button" onClick={onClick} aria-haspopup="menu" aria-expanded={expanded} aria-label="Menu profil"
    className="b25-header-control b25-header-profile flex items-center border border-gold/25 bg-background/55 backdrop-blur-md transition hover:border-gold/60">
    {avatar}
    {!compact && <span className="min-w-0 text-left leading-tight">
      <span className="block truncate text-sm font-semibold">{name || 'Pengguna'}</span>
      <span className="block truncate text-xs text-gold">{position || 'Pengguna'}</span>
    </span>}
    <ChevronDown aria-hidden="true" className={`size-4 shrink-0 text-gold transition ${expanded?'rotate-180':''}`}/>
  </button>;
}

export function HeaderNotificationButton({unread,onClick}:{unread:number;onClick:()=>void}) {
  return <button type="button" onClick={onClick} aria-label={`Pusat notifikasi, ${unread} belum dibaca`}
    className="b25-notice-bell b25-header-control b25-header-bell relative grid shrink-0 place-items-center border border-gold/30 bg-background/60 text-gold-light transition hover:border-gold/70 focus-visible:outline-2 focus-visible:outline-gold">
    {unread>0?<BellRing className="size-5" aria-hidden="true"/>:<Bell className="size-5" aria-hidden="true"/>}
    {unread>0 && <span aria-hidden="true" className={`b25-header-notice-count ${unread>99?'b25-header-notice-many':''}`}><span>{unread>99?'99+':unread}</span></span>}
  </button>;
}
