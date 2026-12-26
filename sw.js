/**
 * OpenForge — Service Worker (Network-First con fallback cache & controllo aggiornamenti)
 * Compatibile con GitHub Pages (percorsi relativi).
 * Ad ogni rilascio incrementa CACHE_NAME per attivare il toast di aggiornamento automatico.
 */

const CACHE_NAME = 'openforge-v0.5.0';
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './style.css?v=0.5.0',
  './app.js?v=0.5.0',
  './threeMF.js?v=0.5.0',
  './preview3d.js?v=0.5.0',
  './worker.js?v=0.5.0',
  './manifest.json',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  // Non chiamiamo skipWaiting() qui: se esiste già un SW attivo, il nuovo resta in "waiting"
  // così l'app può mostrare il banner animato "Nuova versione di OpenForge disponibile!".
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

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  // Lascia passare direttamente le richieste cross-origin (CDN openscad-wasm / JSZip)
  if (url.origin !== self.location.origin) return;

  // Per navigazione / index.html evita la cache HTTP del browser
  const isHtmlNav =
    event.request.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  const networkRequest = isHtmlNav
    ? new Request(event.request, { cache: 'no-store' })
    : event.request;

  event.respondWith(
    fetch(networkRequest)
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
