// Offline-Kopie: erst Netz (mit kurzem Limit), sonst gespeicherte Fassung
const C = 'raummass-6', F = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', ...['glm', 'store', 'geom', 'model', 'roof', 'plan', 'view3d', 'app'].map(f => `js/${f}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('raummass-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const net = fetch(e.request, { cache: 'no-cache' }).then(async r => { if (r.ok) (await caches.open(C)).put(e.request, r.clone()); return r; });
  const slow = new Promise((_, no) => setTimeout(no, 3000));
  e.respondWith(Promise.race([net, slow]).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || net)));
});
