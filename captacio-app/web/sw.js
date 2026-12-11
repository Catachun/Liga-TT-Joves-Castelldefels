// Service worker senzill: primer xarxa, si no hi ha connexió fa servir la còpia guardada.
// Les llibreries i fonts del dossier (CDN) es guarden la primera vegada i després es fan servir des del mòbil.
const CACHE = "captacio-ttj-v8", CDN_CACHE = "captacio-ttj-cdn-v1";
const SHELL = ["./", "index.html", "app.js", "store.js", "config.js", "idb.js", "dossier-textos.js", "dossier-pdf.js", "plantilles.js", "programes.js", "proposta-pdf.js", "mapa.js", "logos.js", "img/escut.png", "styles.css", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"];
const CDNS = ["cdn.jsdelivr.net", "unpkg.com"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== CDN_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (CDNS.includes(u.hostname) && /@\d/.test(u.pathname)) { // versions fixes: primer la còpia guardada
    e.respondWith(caches.open(CDN_CACHE).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok || r.type === "opaque") c.put(e.request, r.clone()); return r; }))));
    return;
  }
  if (u.origin !== location.origin || u.pathname.startsWith("/__/")) return; // el login de Google no passa per la memòria cau
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
