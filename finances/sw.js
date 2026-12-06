// Generat per tools/build-pwa.php. Versió: 6acfba2f96
const CACHE = 'finances-6acfba2f96';
const FILES = [".\/","index.html","manifest.webmanifest","icon-192.png","icon-512.png","style.css?v=6acfba2f96","charts.js?v=6acfba2f96","decrypt-fallback.js?v=6acfba2f96","app.js?v=6acfba2f96"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // tipografies de Google: les gestiona el navegador
  // Primer la xarxa per a la pàgina (així arriben les versions noves), i la còpia si no hi ha connexió
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put('./', c)); return r; })
      .catch(() => caches.match('./')));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});