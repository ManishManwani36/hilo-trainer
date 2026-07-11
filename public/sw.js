// Offline shell for True Count. Hand-rolled on purpose — a single-page app with
// hashed immutable assets is the one case where a service worker fits in ~60 lines.
// Install precaches the shell plus every asset index.html (and its CSS, for fonts)
// references, so the app works offline from the very first visit.
// ponytail: no workbox; if precache manifests or update UX ever matter, switch to vite-plugin-pwa.
const CACHE = 'truecount-v4'
// Scope-relative root ('/' locally, '/hilo-trainer/' on GitHub Pages).
const ROOT = new URL(self.registration.scope).pathname

async function precache() {
  const cache = await caches.open(CACHE)
  await cache.add(ROOT)
  const html = await (await cache.match(ROOT)).text()
  const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => !u.startsWith('//'))
  await cache.addAll([...new Set(assets)])
  const cssUrl = assets.find((u) => u.endsWith('.css'))
  if (cssUrl) {
    const css = await (await cache.match(cssUrl)).text()
    const fonts = [...new Set([...css.matchAll(/url\((\/[^)]+\.woff2?)\)/g)].map((m) => m[1]))]
    // Fonts are best-effort: a missing weight shouldn't fail the whole install.
    await Promise.allSettled(fonts.map((f) => cache.add(f)))
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache())
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return

  // Navigations: network-first so a deploy is picked up next launch; cached shell offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put(ROOT, copy))
          return res
        })
        .catch(() => caches.match(ROOT, { ignoreVary: true })),
    )
    return
  }

  // Everything else (hashed js/css/fonts/icons): cache-first, fill on miss.
  // ignoreVary: Vite emits crossorigin scripts whose Origin header trips the
  // server's Vary and breaks matching against the plain precached entries.
  event.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put(req, copy))
          }
          return res
        }),
    ),
  )
})
