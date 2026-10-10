/**
 * Saree Catalogue Generator Service Worker
 * Secure PWA Service Worker for offline static app shell.
 * 
 * SECURITY MANDATE:
 * - NEVER cache private stock data, extracted rows, catalogues, or signed URLs.
 * - NEVER cache Supabase API, Auth, Storage, or Gemini API requests.
 * - Only cache static app assets (HTML, CSS, JS, Fonts, Icons).
 */

const CACHE_NAME = 'saree-catalogue-v1';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
];

// URLs that MUST NEVER be cached under any circumstances
function isSensitiveOrApiRequest(url) {
  const urlStr = url.href || '';
  return (
    urlStr.includes('supabase.co') ||
    urlStr.includes('/rest/v1/') ||
    urlStr.includes('/auth/v1/') ||
    urlStr.includes('/storage/v1/') ||
    urlStr.includes('/functions/v1/') ||
    urlStr.includes('generativelanguage.googleapis.com') ||
    urlStr.includes('token') ||
    urlStr.includes('apikey')
  );
}

// Install Event: Pre-cache static app shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[ServiceWorker] Pre-cache warning:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// Activate Event: Clean up stale caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event: Selective secure routing
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // 1. NON-GET requests -> Network Only
  if (req.method !== 'GET') {
    return;
  }

  // 2. SENSITIVE & API REQUESTS -> Strictly Network Only (No Caching)
  if (isSensitiveOrApiRequest(url)) {
    event.respondWith(fetch(req));
    return;
  }

  // 3. Navigation requests (HTML pages) -> Network first with cache fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => {
        return caches.match('/index.html');
      })
    );
    return;
  }

  // 4. Static assets (JS, CSS, SVGs, Images, Fonts) -> Stale-While-Revalidate
  event.respondWith(
    caches.match(req).then((cachedResponse) => {
      const fetchPromise = fetch(req).then((networkResponse) => {
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === 'basic'
        ) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(req, responseToCache);
          });
        }
        return networkResponse;
      }).catch(() => {
        // Network failed, return cached response if available
        return cachedResponse;
      });

      return cachedResponse || fetchPromise;
    })
  );
});
