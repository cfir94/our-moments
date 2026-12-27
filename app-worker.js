const installCache = 'our-moments-install-icons-v1'
const iconUrls = new Set([180, 192, 512].map(size =>
  new URL(`install-icon-${size}.png`, self.registration.scope).href))

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !iconUrls.has(event.request.url)) return
  event.respondWith(caches.match(event.request.url, { cacheName: installCache }).then(response =>
    response ?? new Response(null, { status: 404 })))
})
