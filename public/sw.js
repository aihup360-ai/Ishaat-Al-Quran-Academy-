// Ishaat Al Quran Academy — Minimal Safety-First Service Worker
// Strictly caches ONLY safe static assets. NEVER caches /api/*, /ws/*, auth,
// sessions, payments, bookings, attendance, financial data, PDFs, or audio streams.

const CACHE_VERSION = 'v1';
const STATIC_CACHE = `iqa-static-shell-${CACHE_VERSION}`;

const PRECACHE_ASSETS = [
  '/manifest.json',
  '/icon.svg',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/fonts/indopak-nastaleeq.woff2',
];

const MEDIA_OR_DOC_EXT = /\.(?:pdf|mp3|wav|ogg|m4a|aac|flac|webm|mp4)$/i;

function isSafeStaticPath(pathname) {
  if (
    pathname.startsWith('/api/') ||
    pathname === '/api' ||
    pathname.startsWith('/ws/') ||
    pathname === '/ws' ||
    pathname.startsWith('/.well-known/') ||
    pathname.startsWith('/assets/aistudio/') ||
    pathname === '/sw.js'
  ) {
    return false;
  }

  if (MEDIA_OR_DOC_EXT.test(pathname)) {
    return false;
  }

  if (PRECACHE_ASSETS.includes(pathname)) {
    return true;
  }

  // Only Vite hashed bundles, static fonts, and app icons
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/icons/')
  );
}

function buildOfflineHtml() {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#064E3B" />
    <title>Offline — Ishaat Al Quran Academy</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #FAF8F4;
        color: #111827;
        padding: 24px;
        text-align: center;
      }
      .card {
        max-width: 400px;
        background: #FFFFFF;
        border: 1px solid #E5E7EB;
        border-radius: 16px;
        padding: 28px 24px;
      }
      h1 { font-size: 20px; margin: 0 0 8px; color: #064E3B; }
      p { font-size: 14px; line-height: 1.5; color: #4B5563; margin: 0 0 20px; }
      button {
        background: #065F46;
        color: #FFFFFF;
        border: 0;
        border-radius: 10px;
        padding: 10px 20px;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>You are currently offline</h1>
      <p>Ishaat Al Quran Academy needs an internet connection to load live classes, account dashboards, payments, and fresh Quran data.</p>
      <button type="button" onclick="window.location.reload()">Try Again</button>
    </div>
  </body>
</html>`;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_ASSETS.map((asset) => cache.add(new Request(asset, { cache: 'reload' })))
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('iqa-static-shell-') && key !== STATIC_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept non-GET, authenticated, or byte-range streaming requests
  if (
    request.method !== 'GET' ||
    request.headers.has('Authorization') ||
    request.headers.has('Range')
  ) {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle same-origin HTTP(S) requests; leave Quran APIs, audio CDNs,
  // Google Fonts, Safepay, and WebSockets completely untouched.
  if (
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.origin !== self.location.origin
  ) {
    return;
  }

  // Navigation requests: always go straight to network (never cache private HTML).
  // Provide a minimal offline page only if the network fails.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(buildOfflineHtml(), {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          })
      )
    );
    return;
  }

  if (!isSafeStaticPath(url.pathname)) {
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        return cached;
      }
      return fetch(request).then((response) => {
        const cacheControl = (response.headers.get('Cache-Control') || '').toLowerCase();
        const isPrivate =
          cacheControl.includes('no-store') ||
          cacheControl.includes('private') ||
          response.headers.has('Set-Cookie');

        if (response.status === 200 && response.type === 'basic' && !isPrivate) {
          const clone = response.clone();
          caches.open(STATIC_CACHE).then((cache) => cache.put(request, clone));
        }
        return response;
      });
    })
  );
});
