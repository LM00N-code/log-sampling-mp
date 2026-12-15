/* Service worker: app shell bisa dibuka tanpa sinyal.
   Strategi network-first tanpa cache HTTP (cache: no-cache = selalu cek ke server), saat offline pakai cache. */
const CACHE = "log-sampling-v0.8.0-r3";
const FONT_CACHE = "log-sampling-fonts";
const SHELL = ["./", "index.html", "css/styles.css", "js/config.js", "js/icons.js", "js/store.js", "js/sync.js", "js/video.js", "js/template.js", "js/app.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "fonts/instrument-400.woff2", "fonts/instrument-500.woff2", "fonts/instrument-600.woff2", "fonts/wix-600.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== FONT_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  /* Font Manrope dari Google Fonts: ambil dari cache dulu, perbarui di latar, supaya tetap tampil saat offline */
  if (req.method === "GET" && /^https:\/\/fonts\.(googleapis|gstatic)\.com$/.test(url.origin)) {
    e.respondWith(caches.open(FONT_CACHE).then((c) => c.match(req).then((hit) => {
      const net = fetch(req).then((res) => { if (res.ok || res.type === "opaque") c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })));
    return;
  }
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/poc/")) return;
  e.respondWith(
    fetch(req, { cache: "no-cache" }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html")))
  );
});
