/* Service worker généré par build.py : met toute l'application en cache pour fonctionner sans Internet. */
const CACHE = "gestion-fdc-f4c60da605";
const ASSETS = ['./', 'api.js', 'app.js', 'boot.js', 'changelog.js', 'core.js', 'engine.js', 'i18n.js', 'i18n_data.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/logo.svg', 'index.html', 'manifest.webmanifest', 'pdfsheet.js', 'pdftext.js', 'pyrandom.js', 'store.js', 'style.css', 'vendor/LICENSE_pdf-lib.md', 'vendor/LICENSE_pdfjs', 'vendor/pdf-lib.min.js', 'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs', 'vendor/standard_fonts/FoxitFixed.pfb', 'vendor/standard_fonts/FoxitFixedBold.pfb', 'vendor/standard_fonts/FoxitSerif.pfb', 'vendor/standard_fonts/FoxitSerifBold.pfb', 'vendor/standard_fonts/LICENSE_FOXIT', 'vendor/standard_fonts/LICENSE_LIBERATION', 'vendor/standard_fonts/LiberationSans-Bold.ttf', 'vendor/standard_fonts/LiberationSans-BoldItalic.ttf', 'vendor/standard_fonts/LiberationSans-Italic.ttf', 'vendor/standard_fonts/LiberationSans-Regular.ttf', 'viewer.js'];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("gestion-fdc-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const url = new URL(r.url);
  if (url.origin !== location.origin) return;
  e.respondWith(caches.match(r, { ignoreSearch: true }).then((hit) => hit || fetch(r).then((resp) => {
    if (resp && resp.ok) { const copy = resp.clone(); caches.open(CACHE).then((c) => c.put(r, copy)); }
    return resp;
  }).catch(() => (r.mode === "navigate" ? caches.match("./") : Response.error()))));
});
