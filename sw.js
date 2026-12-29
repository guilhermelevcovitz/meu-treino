const CACHE_PREFIX = 'meu-treino-';
const CACHE = 'meu-treino-v127-release';
const ASSETS = [
  './',
  './index.html',
  './assets/css/app.css?v=133',
  './assets/img/meu-treino-logo.png',
  './assets/img/meu-treino-logo.svg?v=50',
  './assets/js/app.js?v=112',
  './assets/js/ui.js?v=27',
  './assets/js/charts.js?v=102',
  './assets/js/activities.js?v=30',
  './assets/js/data-tools.js?v=26',
  './assets/js/core.js?v=29',
  './assets/vendor/supabase-2.120.0.js',
  './assets/js/cloud-sync.js?v=13',
  './privacidade.html',
  './termos.html',
  './manifest.webmanifest?v=50',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map(key => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);

    if (request.mode === 'navigate') {
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put('./index.html', response.clone());
        return response;
      } catch {
        return (await cache.match('./index.html')) || Response.error();
      }
    }

    const cached = await cache.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch {
      return new Response('Recurso indisponível sem conexão.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
