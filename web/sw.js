const files = __APP_SHELL__;
const cacheName = 'ericfeed-shell-' + files.find(file => file.endsWith('.js'));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key =>
    key.startsWith('ericfeed-shell-') && key !== cacheName).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || /^\/(api|auth)\//.test(url.pathname)) return;
  if (event.request.mode === 'navigate' && (url.pathname === '/' || /^\/(?:continue-reading|recently-added|reading-history|publications\/[^/]+)$/.test(url.pathname))) {
    event.respondWith(fetch(event.request).catch(() => caches.match('/', { cacheName })));
  } else if (files.includes(url.pathname)) {
    event.respondWith(caches.match(event.request, { cacheName }).then(file => file ?? fetch(event.request)));
  }
});
