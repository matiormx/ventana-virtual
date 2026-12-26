const CACHE = 'ventana-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ventana-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function networkFirst(request, fallbackKey) {
  const cache = await caches.open(CACHE);
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(request, { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) await cache.put(fallbackKey, res.clone());
    else if (res.status >= 500) return (await cache.match(fallbackKey)) || res;
    return res;
  } catch (err) {
    const hit = await cache.match(fallbackKey);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/apk') return;
  if (e.request.mode === 'navigate') {
    e.respondWith(networkFirst(e.request, '/'));
  } else if (url.pathname.startsWith('/api/')) {
    if (url.pathname.endsWith('/state')) e.respondWith(networkFirst(e.request, url.pathname));
  } else {
    e.respondWith(caches.match(e.request, { ignoreVary: true }).then((hit) => hit || fetch(e.request)));
  }
});
