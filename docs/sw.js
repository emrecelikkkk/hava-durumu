// Uygulama dosyalarını saklar; internet yokken de açılır. Tahminler burada değil, uygulamanın kendi önbelleğindedir.
const C = 'hava-3a7b9766', FILES = ['./', 'manifest.webmanifest', 'icon.svg', 'icon.png'];
addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('hava-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r ?? Response.error())));
});
