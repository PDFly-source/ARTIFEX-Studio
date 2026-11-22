/**
 * ARTIFEX Studio service worker.
 *
 * Deployment-aware: the app is served from a repository sub-path on GitHub
 * Pages (e.g. /ARTIFEX-Studio/), so every URL below is derived from the
 * registration scope instead of being hard-coded to the domain root.
 *
 * Caching policy:
 *  - Only same-origin application assets are ever cached.
 *  - Artifact source code lives in IndexedDB and is never cached here.
 *  - Navigations are network-first with the cached app shell as offline
 *    fallback, so a deploy never traps users on a stale build.
 */

const SCOPE_PATH = new URL(self.registration.scope).pathname; // "/ARTIFEX-Studio/"
const BASE = SCOPE_PATH.endsWith('/') ? SCOPE_PATH.slice(0, -1) : SCOPE_PATH;
const SHELL_URL = `${BASE}/`;

const CACHE_VERSION = 'artifex-studio-v3';
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const ASSET_CACHE = `${CACHE_VERSION}-assets`;

const PRECACHE_URLS = [
  SHELL_URL,
  `${BASE}/manifest.webmanifest`,
  `${BASE}/icon.svg`,
  `${BASE}/icons/icon-192.png`,
  `${BASE}/icons/icon-512.png`,
  `${BASE}/icons/icon-maskable-512.png`,
  `${BASE}/apple-touch-icon.png`,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
        )
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('artifex-studio-') && !key.startsWith(CACHE_VERSION))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isStaticAsset(pathname) {
  return (
    pathname.startsWith(`${BASE}/_next/static/`) ||
    pathname.startsWith(`${BASE}/icons/`) ||
    pathname === `${BASE}/icon.svg` ||
    pathname === `${BASE}/apple-touch-icon.png` ||
    /\.(?:js|css|woff2?|png|svg|ico|webmanifest)$/i.test(pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only GET requests are cacheable; never touch blob:, data: or extensions.
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Same-origin only: user artifact HTML may reference anything, and we never
  // cache third-party responses on the user's behalf.
  if (url.origin !== self.location.origin) return;

  // Leave dev/build internals alone.
  if (
    url.pathname.startsWith('/_next/webpack-hmr') ||
    url.pathname.startsWith('/__nextjs') ||
    url.pathname.startsWith(`${BASE}/api/`)
  ) {
    return;
  }

  // Navigations: network-first so a fresh deploy wins, cached shell offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(SHELL_URL, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const shell = await caches.match(SHELL_URL);
          if (shell) return shell;
          return new Response(
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ARTIFEX Studio - Offline</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0B1020;color:#F4F6FC;font-family:system-ui,sans-serif;padding:24px}main{max-width:420px;border:1px solid #26334B;background:#141E32;border-radius:16px;padding:28px}h1{font-size:20px;margin:0 0 8px}p{color:#A6B2C8;font-size:14px;line-height:1.6;margin:0 0 16px}button{background:#7657FF;color:#fff;border:none;border-radius:10px;padding:10px 16px;font-weight:600;cursor:pointer}</style></head><body><main><h1>ARTIFEX Studio is offline</h1><p>The application shell has not been cached yet for this route. Reconnect once to finish caching, then reload.</p><button onclick="location.reload()">Retry</button></main></body></html>',
            {
              status: 200,
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
            }
          );
        })
    );
    return;
  }

  // Static assets: cache-first with background revalidation.
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => undefined);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const netResponse = await networkPromise;
        return netResponse || new Response('', { status: 503 });
      })
    );
  }
});
