// Uygulama dosyalarını saklar; internet yokken de açılır. Tahminler burada değil, uygulamanın kendi önbelleğindedir.
const C = 'hava-2b47b94e', FILES = ['./', 'manifest.webmanifest', 'icon.svg', 'icon.png'];
addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('hava-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Önce ağ, hep taze kopya. Sinyal zayıfsa 4 saniye sonra saklanan uygulama açılır, taze kopya arkadan iner.
  const saved = () => caches.match(e.request, { ignoreSearch: true });
  const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); } return r; });
  const slow = new Promise(done => setTimeout(done, 4000)).then(saved);
  e.waitUntil(net.catch(() => {}));
  e.respondWith(Promise.race([net, slow.then(r => r ?? net)]).catch(() => saved().then(r => r ?? Response.error())));
});
