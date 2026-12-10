/* Service worker: app shell bisa dibuka tanpa sinyal.
   Strategi network-first tanpa cache HTTP (cache: no-cache = selalu cek ke server), saat offline pakai cache. */
const CACHE = "log-sampling-v0.6.1";
const SHELL = ["./", "index.html", "css/styles.css", "js/config.js", "js/icons.js", "js/store.js", "js/sync.js", "js/video.js", "js/template.js", "js/app.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "fonts/instrument-400.woff2", "fonts/instrument-500.woff2", "fonts/instrument-600.woff2", "fonts/wix-600.woff2", "fonts/sourcecode-400.woff2", "fonts/sourcecode-500.woff2", "fonts/sourcecode-600.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/poc/")) return;
  e.respondWith(
    fetch(req, { cache: "no-cache" }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html")))
  );
});
