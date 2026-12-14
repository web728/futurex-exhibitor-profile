/* Only these public, static files may be cached. Never cache private pages, APIs or badges. */
const CACHE = "futurex-event-tools-v4";
const ASSETS = ["./scanner.html", "./ui.css", "./scanner.js", "./badge-format.js", "./vendor/jsQR.js", "./manifest.webmanifest", "./icon.svg"];
const urls = ASSETS.map((path) => new URL(path, self.registration.scope).href);
self.addEventListener("install", (event) => { event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(urls.map((url) => new Request(url, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (event) => { event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("futurex-event-tools-") && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || !urls.includes(event.request.url)) return;
  // Cache-first for versioned shell assets: a weak connection must not block the scanner UI.
  event.respondWith(caches.match(event.request, { cacheName: CACHE }).then(async (cached) => {
    if (cached) return cached;
    try {
      const response = await fetch(event.request);
      if (response.ok && response.type === "basic") { const cache = await caches.open(CACHE); await cache.put(event.request, response.clone()); }
      return response;
    } catch { return new Response("Offline shell unavailable. Connect once online.", { status: 503, headers: { "Content-Type": "text/plain" } }); }
  }));
});
