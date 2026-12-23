// Guarda la app para que abra sin conexión. La música de internet no se toca.
const CACHE = 'onda-1';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/theme.js', 'js/main.js',
  'js/core/net.js', 'js/core/queue.js', 'js/core/store.js', 'js/core/id3.js', 'js/core/yt.js', 'js/core/player.js',
  'js/sources/audius.js', 'js/sources/archive.js', 'js/sources/radio.js', 'js/sources/local.js', 'js/sources/youtube.js',
  'js/ui/dom.js', 'js/ui/rows.js', 'js/ui/nowplaying.js', 'js/ui/views.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('onda-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Primero la red, para tener siempre la última versión; si no hay, lo guardado.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request, { signal: AbortSignal.timeout(6000) });
      if (res.ok && res.status === 200) cache.put(e.request, res.clone());
      return res;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true })) ?? (e.request.mode === 'navigate' ? await cache.match('index.html') : null) ?? Response.error();
    }
  })());
});
