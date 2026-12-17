const CACHE_NAME = 'via-lattea-shell-v1'
const PRECACHE_URLS = [
  '/manifest.webmanifest',
  '/summit.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  if (request.headers.has('range')) return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname === '/progress' || url.pathname.startsWith('/progress/')) return

  // Network-First for HTML navigations with cached app-shell fallback offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone()
            const cacheKey = url.pathname === '/' ? '/' : request
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy)).catch(() => {})
          }
          return response
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME)
          return (await cache.match(url.pathname === '/' ? '/' : request)) || (await cache.match('/')) || Response.error()
        }),
    )
    return
  }

  // Network-First for manifest so updates land immediately while remaining available offline
  if (url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put('/manifest.webmanifest', copy)).catch(() => {})
          }
          return response
        })
        .catch(async () => (await caches.match('/manifest.webmanifest')) || Response.error()),
    )
    return
  }

  // Cache-First for immutable Vite hashed bundles and app icons
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request)
        if (cached) return cached
        const response = await fetch(request)
        if (response.ok && response.type === 'basic') {
          cache.put(request, response.clone()).catch(() => {})
        }
        return response
      }),
    )
  }
})
