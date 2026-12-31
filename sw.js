/**
 * OpenForge — Service Worker (Network-First con fallback cache & controllo aggiornamenti)
 * Compatibile con GitHub Pages (percorsi relativi).
 * Ad ogni rilascio incrementa CACHE_NAME per attivare il toast di aggiornamento automatico.
 */

const SW_VERSION = 'v0.17.0';
const CACHE_NAME = `openforge-${SW_VERSION}`;
// Solo asset statici core dell'app: i modelli della Galleria (models/*) sono dinamici
// (aggiunti/eliminati via GitHub API) e vengono cachati a runtime dal fetch handler e da IndexedDB.
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './style.css?v=0.17.0',
  './app.js?v=0.17.0',
  './threeMF.js?v=0.17.0',
  './preview3d.js?v=0.17.0',
  './gallery.js?v=0.17.0',
  './githubSync.js?v=0.17.0',
  './localStore.js?v=0.17.0',
  './editorTools.js?v=0.17.0',
  './worker.js?v=0.17.0',
  './manifest.json',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/fonts/LiberationSans-Regular.ttf',
  './assets/fonts/LiberationSans-Bold.ttf',
  './assets/fonts/LiberationSans-Italic.ttf',
  './assets/fonts/LiberationSans-BoldItalic.ttf',
  './assets/fonts/LiberationMono-Regular.ttf',
  './models/catalog.json',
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
  if (!event.data) return;

  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (event.data.type === 'GET_VERSION') {
    const payload = { type: 'VERSION', version: SW_VERSION, cacheName: CACHE_NAME };
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(payload);
    } else if (event.source && typeof event.source.postMessage === 'function') {
      event.source.postMessage(payload);
    }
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
