const CACHE = "xfounder-shell-v2";
const OFFLINE_PAGE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([
    OFFLINE_PAGE,
    "/icon.svg",
    "/manifest.webmanifest",
  ])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith("xfounder-shell-") && key !== CACHE).map((key) => caches.delete(key)),
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () =>
      (await caches.match(OFFLINE_PAGE)) || new Response("离线时福利目录数据不可用。", {
        status: 503,
        headers: { "content-type": "text/plain; charset=utf-8" },
      }),
    ));
    return;
  }

  const staticAsset = url.pathname.startsWith("/_next/static/")
    || url.pathname === "/icon.svg"
    || url.pathname === "/manifest.webmanifest";
  if (!staticAsset) return;

  event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      void caches.open(CACHE).then((cache) => cache.put(request, copy));
    }
    return response;
  })));
});
