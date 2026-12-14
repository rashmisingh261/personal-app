/* Life OS service worker.
 * - Caches ONLY the static app shell (same-origin GET, hashed build assets, icons).
 * - NEVER caches Supabase/API traffic or any cross-origin request, so private data is never stored or served stale.
 * - If a page navigation fails (offline), shows /offline.html. There is no offline write queue: nothing is
 *   "synced later", so the UI never claims offline changes were saved.
 */
const VERSION = 'v1'
const SHELL = `lifeos-shell-${VERSION}`
const PRECACHE = ['/offline.html', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('lifeos-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return // let the network handle API / storage calls

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/offline.html')))
    return
  }
  // Hashed build assets are immutable: cache-first.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(req, copy)) }
        return res
      })),
    )
  }
})
