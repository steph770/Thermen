// App-Gerüst: Netz zuerst (Updates kommen sofort an), offline aus dem Zwischenspeicher. Lokale Fotos: Zwischenspeicher zuerst.
const V = "7";
const GERUEST = `thermen-v${V}`, FOTOS = "thermen-fotos-v1";
const DATEIEN = ["./", "index.html", `app.css?v=${V}`, `app.js?v=${V}`, `daten.js?v=${V}`, `sync.js?v=${V}`, `route.js?v=${V}`, `planer.js?v=${V}`, `minikarte.js?v=${V}`, `wege.js?v=${V}`, `zeiten.js?v=${V}`, `firebase-config.js?v=${V}`, "fonts/fonts.css?v=1", "fonts/mona-latin.woff2", "fonts/mona-latin-ext.woff2", "vendor/leaflet.css?v=1", "vendor/leaflet.js?v=1", "manifest.webmanifest", "icons/therme.svg", "icons/therme-192.png"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(GERUEST).then((c) => c.addAll(DATEIEN)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("thermen-") && ![GERUEST, FOTOS].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.includes("/bilder/")) {
    e.respondWith(caches.open(FOTOS).then((c) => c.match(r).then((t) => t || fetch(r).then((a) => { if (a.ok) c.put(r, a.clone()); return a; }))));
    return;
  }
  e.respondWith(
    fetch(r, { cache: "no-cache" }).then((a) => { if (a.ok) { const k = a.clone(); caches.open(GERUEST).then((c) => c.put(r, k)); } return a; })
      .catch(() => caches.match(r).then((t) => t || (r.mode === "navigate" ? caches.match("./") : Response.error())))
  );
});
