/* B25 PWA v1: offline notice only. Never cache authenticated app data. */
const OFFLINE_CACHE = "b25-offline-notice-v1";
const OFFLINE_PATH = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(OFFLINE_CACHE).then((cache) => cache.add(OFFLINE_PATH))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith("b25-offline-notice-") && key !== OFFLINE_CACHE)
        .map((key) => caches.delete(key)),
    )).then(() => self.clients.claim()),
  );
});

// Live requests remain network-only; no app shell, HTML, API, auth, guest or
// financial data is ever saved by this service worker.
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(request).catch(async () => {
      const offline = await caches.match(OFFLINE_PATH, { ignoreSearch: true });
      return offline || Response.error();
    }),
  );
});


/* Push support is strictly additive; the existing offline notice is unchanged.
 * The dispatcher must be authenticated server-side, never from browser secrets.
 * A push payload cannot navigate outside these authenticated app routes.
 */
const ALLOWED_NOTICE_PATHS = new Set([
  "/", "/booking", "/transaksi", "/keuangan", "/housekeeping", "/kamar",
]);
self.addEventListener("push", (event) => {
  let info = {};
  try { info = event.data ? event.data.json() : {}; } catch { info = {}; }
  const title = typeof info.title === "string" && info.title.length < 100
    ? info.title : "Baturaden 25 Homestay";
  const path = ALLOWED_NOTICE_PATHS.has(info.url) ? info.url : "/";
  const safeBody = "Aktivitas operasional terbaru. Buka aplikasi untuk melihat rinciannya.";
  event.waitUntil(self.registration.showNotification(title, {
    body: safeBody,
    icon: "/pwa/icon-192.png",
    badge: "/pwa/icon-192.png",
    tag: typeof info.id === "string" ? info.id.slice(0, 96) : "b25-operasional",
    data: { url: path },
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = ALLOWED_NOTICE_PATHS.has(event.notification.data?.url)
    ? event.notification.data.url : "/";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const matching = windows.find(client => {
      try { return new URL(client.url).origin === self.location.origin; }
      catch { return false; }
    });
    if (matching) {
      await matching.focus();
      if ("navigate" in matching) await matching.navigate(target);
      return;
    }
    await self.clients.openWindow(target);
  })());
});
