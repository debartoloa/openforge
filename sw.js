/**
 * OpenForge — Service Worker (Network-First con fallback cache)
 * Compatibile con GitHub Pages (percorsi relativi).
 */

const CACHE_NAME = 'openforge-v0.3.0';
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './style.css?v=0.3.0',
  './app.js?v=0.3.0',
  './threeMF.js?v=0.3.0',
  './worker.js?v=0.3.0',
  './manifest.json',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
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
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  // Lascia passare direttamente le richieste cross-origin (CDN openscad-wasm / JSZip)
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
