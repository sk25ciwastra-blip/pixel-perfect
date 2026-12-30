import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { usePeran } from "../lib/peran";
import { canViewFnbPlaceholder } from "../lib/fnb-placeholder-access";
import { canViewKinerjaPreview } from "../lib/kinerja-preview-access";
import { canAccessSupervisorOperationalPage } from "../lib/supervisor-routes";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { PeranProvider } from "../lib/peran";
import { Opening } from "../components/opening";
import logoBaturaden from "../assets/logo-baturaden-25.png.asset.json";
import { installLiveAutoCapitalization } from "../lib/live-auto-capitalization";
import { installPremiumFormValidation } from "../lib/premium-form-validation";
import "../components/premium-form-validation.css";
import { Toaster } from "../components/ui/sonner";
import { registerOfflineSafePwa } from "../lib/pwa";
import { PremiumConfirmationProvider } from "@/components/premium-confirmation";
import { OperationalNotificationProvider } from "../components/notifikasi-operasional";
import { ModeTampilanProvider } from "../components/mode-tampilan";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Halaman tidak ditemukan</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Halaman yang dicari tidak tersedia.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Kembali ke beranda
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Halaman tidak dapat dimuat
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Terjadi kendala. Coba lagi atau kembali ke beranda.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Coba lagi
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Kembali ke beranda
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Baturaden 25 Homestay" },
      {
        name: "description",
        content: "Aplikasi manajemen operasional Baturaden 25 Homestay.",
      },
      { name: "author", content: "Baturaden 25 Homestay" },
      { name: "theme-color", content: "#08090A" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { property: "og:title", content: "Baturaden 25 Homestay" },
      {
        property: "og:description",
        content: "Aplikasi manajemen operasional Baturaden 25 Homestay.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@Lovable" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap",
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "preload", as: "image", href: logoBaturaden.url },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/pwa/icon-192.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const { pathname } = useLocation();
  const guestRoute = pathname === '/pesan-dapur' || pathname === '/pesan-dapur/';

  // Public guest QR pages must never mount staff providers, deposit dialogs,
  // opening animations or staff document effects, even with an existing staff session.
  return (
    <QueryClientProvider client={queryClient}>
      <ModeTampilanProvider>{guestRoute ? <Outlet /> : <OperationalRoot />}</ModeTampilanProvider>
    </QueryClientProvider>
  );
}

function OperationalRoot() {
  // Covers all operational screens and Radix portals, including raw <input>
  // controls not rendered through the shared Input component.
  useEffect(() => installLiveAutoCapitalization(document), []);
  useEffect(() => installPremiumFormValidation(document), []);
  useEffect(() => registerOfflineSafePwa(), []);

  return (
    <PeranProvider>
        <OperationalNotificationProvider>
          <Opening />
          <PremiumConfirmationProvider><AccessGate><Outlet /></AccessGate></PremiumConfirmationProvider>
          <Toaster position="top-right" richColors closeButton />
        </OperationalNotificationProvider>
    </PeranProvider>
  );
}

function AccessGate({ children }: { children: ReactNode }) {
  const { siap, masuk, peran, posisiKode } = usePeran();
  const location = useLocation();
  const navigate = useNavigate();
  const isLoginPage = location.pathname === '/auth';
  const isPasswordRecoveryPage = location.pathname === '/reset-password';
  const isFnbGuestPage = location.pathname === '/pesan-dapur';
  const publicPage = isLoginPage || isPasswordRecoveryPage || isFnbGuestPage;

  function bolehAksesHalaman(pathname: string) {
    if (pathname === '/food-beverage') return canViewFnbPlaceholder(peran, posisiKode);
    if (pathname === '/kinerja-karyawan') return canViewKinerjaPreview(peran, posisiKode);
    if (peran === 'owner') return true;
    // Hanya Pengaturan pribadi dan Keamanan dapat dibuka staf.
    if (pathname === '/pengaturan' || pathname === '/pengaturan-keamanan') {
      return Boolean(posisiKode);
    }
    // Read-only payment destinations are available to authorized front-desk staff.
    // Route access does NOT grant account editing; Owner RPC and RLS remain authoritative.
    if (pathname === '/pengaturan-rekening-owner') {
      return posisiKode === 'receptionist' ||
        posisiKode === 'supervisor' ||
        posisiKode === 'inspector';
    }

    switch (posisiKode) {
      case 'supervisor':
        return canAccessSupervisorOperationalPage(pathname);

      case 'receptionist':
        return [
          '/',
          '/kamar',
          '/booking',
          '/check-in',
          '/transaksi',
          '/tamu',
          '/keuangan',
          '/laporan',
        ].includes(pathname);

      case 'housekeeping':
        return ['/', '/kamar', '/housekeeping'].includes(pathname);

      case 'inspector':
        return [
          '/',
          '/kamar',
          '/booking',
          '/transaksi',
          '/tamu',
          '/housekeeping',
        ].includes(pathname);

      case 'investor':
        return ['/', '/kamar'].includes(pathname);

      default:
        return false;
    }
  }

  const aksesDitolak =
    masuk &&
    !publicPage &&
    !bolehAksesHalaman(location.pathname);

  useEffect(() => {
    if (!siap || isFnbGuestPage) return;

    if (!masuk && !publicPage) {
      void navigate({ to: '/auth', replace: true });
    } else if (masuk && isLoginPage) {
      void navigate({ to: '/', replace: true });
    } else if (aksesDitolak) {
      void navigate({ to: '/', replace: true });
    }
  }, [
    siap,
    masuk,
    publicPage,
    isLoginPage,
    isFnbGuestPage,
    aksesDitolak,
    navigate,
  ]);

  if (isFnbGuestPage) return <>{children}</>;

  if (!siap) {
    return <div className="min-h-screen bg-background" />;
  }

  if (
    (!masuk && !publicPage) ||
    (masuk && isLoginPage) ||
    aksesDitolak
  ) {
    return null;
  }

  return (
    <>
      {children}
    </>
  );
}
