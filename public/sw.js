// StarLoop service worker: makes the app installable and quick to open, and shows the last pages offline.
// App files (/assets/*, hashed) are cached forever; pages are network-first; API calls are never cached here.
const CACHE = 'starloop-v3';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/logo.png', '/icon-192.png?v=2']).catch(() => {}))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/s/')) return;
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return r; })));
    return;
  }
  if (req.mode === 'navigate') {
    // Network first, but never make the fan stare at a blank screen: after 2.5 s (or offline) open the
    // saved app instead; it then loads its data (with its own saved copies) as usual.
    const net = fetch(req).then((r) => { if (r.ok && url.pathname === '/') { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('/', copy)); } return r; });
    const saved = new Promise((res) => setTimeout(() => caches.match('/').then(res), 2500));
    e.respondWith(Promise.race([net.catch(() => caches.match('/')), saved.then((r) => r || net)]).then((r) => r || net));
  }
});
