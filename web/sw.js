const files = __APP_SHELL__;
const cacheName = 'ericfeed-shell-' + __CACHE_VERSION__;
self.addEventListener('install', event => {
  // Let open tabs keep their current shell until the new worker can take over.
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(files.map(file => new Request(file, { cache: 'reload' })))));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key =>
    key.startsWith('ericfeed-shell-') && key !== cacheName).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate' && (url.pathname === '/' || url.pathname.startsWith('/articles/')
    || /^\/(?:continue-reading|favorites|recently-added|reading-history|publications\/[^/]+)$/.test(url.pathname))) {
    event.respondWith((async () => {
      const response = await fetch(event.request).catch(() => null);
      if (response && response.status < 500) return response;
      return await caches.match('/', { cacheName }) ?? response ?? Response.error();
    })());
  } else if (files.includes(url.pathname)) {
    event.respondWith(caches.match(event.request, { cacheName }).then(file => file ?? fetch(event.request)));
  }
});
