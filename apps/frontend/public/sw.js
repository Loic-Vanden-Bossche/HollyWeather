// Seuls le secours météo et les icônes sont mémorisés. Ne jamais servir le tableau
// de bord, les mesures privées ou une réponse OAuth depuis le cache du worker.
const cacheName = "hollyweather-install-v1";
const fallback = "/offline.html";
const assets = [fallback, "/icons/icon-192.png", "/icons/badge-96.png"];
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(assets.map((path) => new Request(path, { redirect: "error", cache: "reload" })));
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("hollyweather-install-") && name !== cacheName) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === "navigate" && url.pathname === "/") {
    event.respondWith(
      fetch(req).catch(
        async () => (await (await caches.open(cacheName)).match(fallback)) || Response.error(),
      ),
    );
  } else if (assets.includes(url.pathname) && url.pathname !== fallback) {
    event.respondWith(caches.open(cacheName).then(async (c) => (await c.match(req)) || fetch(req)));
  }
});
self.addEventListener("push", (event) => {
  let payload;
  try {
    payload = event.data.json();
  } catch {}
  const expired = payload?.expires && payload.expires < Date.now();
  const rain = payload?.kind === "rain" || payload?.kind === "storm" || payload?.kind === "snow";
  event.waitUntil(
    self.registration.showNotification(expired ? "HollyWeather" : payload?.title || "HollyWeather", {
      body: expired
        ? "Avis reçu en retard. Consulte les dernières prévisions."
        : payload?.body || "Consulte les dernières alertes météo.",
      lang: "fr",
      tag: payload?.tag || "hollyweather",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      actions: rain ? [{ action: "radar", title: "Voir le radar" }] : [],
      data: { kind: payload?.kind },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const target = new URL(
        event.action === "radar" ? "/?radar=1&monitored=1" : "/?alerts=1&history=1",
        self.location.origin,
      );
      for (const client of await self.clients.matchAll({ type: "window" })) {
        const url = new URL(client.url);
        if (
          url.origin !== target.origin ||
          url.pathname !== "/" ||
          url.searchParams.get("mode") === "station"
        )
          continue;
        try {
          await client.focus();
          const next = await client.navigate(target.href);
          if (next) return;
        } catch {}
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
