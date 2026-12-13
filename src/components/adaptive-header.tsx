import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Bell, BellRing, ChevronDown } from 'lucide-react';
import './adaptive-header.css';

/** Presentation only. All session, role and notification state stays with existing callers. */
export function MobileHeaderBrand() {
  const brandRef = useRef<HTMLDivElement>(null);
  const badgeGradient = useId();
  useEffect(() => {
    const brand = brandRef.current;
    const wordmark = brand?.querySelector<HTMLElement>('.b25-header-logo');
    const lockup = brand?.querySelector<HTMLElement>('.b25-header-lockup');
    const pin = brand?.querySelector<SVGElement>('.b25-brand-lodging');
    const divider = brand?.querySelector<HTMLElement>('.b25-brand-divider');
    if (!brand || !wordmark || !lockup || !pin || !divider) return;
    let disposed = false;
    // Measure the actual font, not an assumed number of ems. Refit after font
    // loading or resizing (including PWA orientation changes).
    const fit = () => {
      if (disposed || brand.clientWidth === 0) return;
      const width = brand.clientWidth;
      const gap = parseFloat(getComputedStyle(lockup).columnGap) || 0;
      const available = width - pin.getBoundingClientRect().width - divider.getBoundingClientRect().width - gap * 2 - 2;
      const target = Math.min(20.25, width * .066 + 2.25, width * .074 + .75);
      wordmark.style.setProperty('--b25-fitted-font', target + 'px');
      const natural = wordmark.getBoundingClientRect().width;
      if (natural > available && available > 0) {
        const size = Math.floor(target * available / natural * 10) / 10;
        wordmark.style.setProperty('--b25-fitted-font', size + 'px');
      }
      brand.setAttribute('data-brand-fitted', 'true');
    };
    fit();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(brand);
    window.addEventListener('resize', fit);
    document.fonts?.ready.then(fit);
    document.fonts?.addEventListener('loadingdone', fit);
    return () => {
      disposed = true;
      observer?.disconnect();
      window.removeEventListener('resize', fit);
      document.fonts?.removeEventListener('loadingdone', fit);
    };
  }, []);
  return <div ref={brandRef} className="b25-header-brand">
    <div className="b25-header-lockup">
    <svg className="b25-brand-lodging" viewBox="0 0 32 36" fill="none" aria-hidden="true" focusable="false">
      <path d="M16 1.8C8.15 1.8 2 7.8 2 15.15c0 7.9 8.35 13.3 12.7 17.3a1.9 1.9 0 0 0 2.6 0C21.65 28.45 30 23.05 30 15.15 30 7.8 23.85 1.8 16 1.8Z" fill="currentColor"/>
      <circle cx="16" cy="15" r="10.6" fill="#111110"/>
      <circle cx="16" cy="15" r="10.2" stroke="currentColor" strokeOpacity=".45" strokeWidth=".7"/>
      <g fill="currentColor">
        <rect x="7.9" y="9.6" width="2.2" height="12.1" rx=".6"/>
        <rect x="9.5" y="15.7" width="14.6" height="4.1" rx="1"/>
        <circle cx="13" cy="13" r="2.25"/>
        <path d="M17 11.2h2.4a4.7 4.7 0 0 1 4.7 4.7H17Z"/>
        <rect x="21.8" y="18.8" width="2.3" height="3" rx=".6"/>
      </g>
      <ellipse cx="16" cy="35" rx="5.6" ry=".8" fill="currentColor" opacity=".65"/>
    </svg>
    <span className="b25-brand-divider" aria-hidden="true"/>
    <div className="b25-header-logo" role="img" aria-label="Baturaden 25 Homestay">
      <span className="b25-brand-name">Baturaden 25</span>
      <span className="b25-brand-homestay">Homestay</span>
      <svg className="b25-brand-verified" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={badgeGradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--b25-brand-gold-light)"/>
            <stop offset=".48" stopColor="var(--b25-brand-gold)"/>
            <stop offset="1" stopColor="var(--b25-brand-gold-deep)"/>
          </linearGradient>
        </defs>
        <path className="b25-brand-badge-face" d="M12 1C13.4 1 14 2.5 15.1 2.8C16.4 3.2 18 2.2 19 3.3C20 4.3 19.5 5.8 20.4 6.7C21.3 7.6 22.8 7.8 23 9.1C23.3 10.4 22 11.4 22.2 12.6C22.4 14 23.5 14.9 22.6 16.1C21.8 17.3 20.4 17.2 19.9 18.3C19.4 19.5 19.6 20.8 18.3 21.1C17 21.5 15.8 20.6 14.7 21.2C13.5 21.8 13.2 23 12 23C10.8 23 9.9 21.7 8.8 21.2C7.6 20.6 6.3 21.5 5.1 21C3.9 20.5 4.3 19 3.7 18C3.1 17 1.6 16.8 1.1 15.6C.6 14.3 1.8 13.2 1.8 12C1.8 10.7 .7 9.6 1.2 8.4C1.7 7.2 3.1 7.1 3.8 6C4.4 4.9 4.2 3.5 5.5 3.1C6.7 2.7 7.9 3.5 9 2.9C10.2 2.3 10.7 1 12 1Z" fill={`url(#${badgeGradient})`} stroke="var(--b25-brand-gold-light)" strokeWidth=".35" strokeLinejoin="round"/>
        <path d="m6.8 12.5 3.4 3.3 7.3-7.4" fill="none" stroke="#14110b" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </div>
    </div>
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

/** Mobile dashboard: keep the date/time readable and greeting vertically aligned. */
export function MobileDashboardGreeting({greeting,role,date,time}:{greeting:string;role:string;date:string;time:string}) {
  return <div className="b25-mobile-dashboard-greeting flex w-full items-center justify-between gap-2 sm:hidden">
    <p className="min-w-0 text-[14px] leading-snug text-foreground/90 b25-dashboard-greeting-text">{greeting}, <span className="font-semibold text-gold-light">{role}</span></p>
    <div className="ml-auto flex shrink-0 items-center gap-1.5 rounded-full border border-gold/25 bg-background/65 px-2 py-1.5 text-[12px] backdrop-blur-md b25-dashboard-date">
      <time className="font-medium capitalize whitespace-nowrap"><span className="b25-date-full">{date}</span><span className="b25-date-short">{date.replace(/^(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu),?/i, day => day.slice(0,3)+",")}</span></time>
      <span className="h-4 w-px bg-gold/30" aria-hidden="true"/>
      <span className="whitespace-nowrap font-semibold tabular-nums text-gold-light">{time} WIB</span>
    </div>
  </div>;
}
