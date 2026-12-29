// 每次发布使用新的版本号，新增静态资源也要列入 FILES。
const VERSION = '1.2.0-pages';
const FILES = [
  'index.html',
  'style.css',
  'manifest.webmanifest',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'maskable-512.png',
  'madoka.webp',
  'kyubey.webp',
  'app.js',
  'ui.js',
  'editor.js',
  'settings.js',
  'storage.js',
  'backup.js',
  'archive.js',
  'photos.js',
  'updates.js',
];

const scopeURL = self.registration.scope;
const prefix = `rijian:${encodeURIComponent(scopeURL)}:`;
const cacheName = prefix + VERSION;
const indexURL = new URL('index.html', scopeURL).href;
const resources = new Set(FILES.map(file => new URL(file, scopeURL).href));

self.addEventListener('install', event => {
  // One atomic cache operation. A missing file aborts installation, leaving
  // the previous worker in control even if the network drops during an update.
  const requests = [...resources].map(url => new Request(url, {
    cache: 'reload',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  }));
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(requests)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const keys = await caches.keys();
    const old = keys.filter(key => key.startsWith(prefix) && key !== cacheName);
    await Promise.allSettled(old.map(key => caches.delete(key)));
  })());
});

// By default the new version waits until the old windows have all closed.
self.addEventListener('message', event => {
  if (event.data === 'APPLY_UPDATE') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  url.hash = '';
  const key = url.href === scopeURL ? indexURL : url.href;
  if (!resources.has(key)) return;
  event.respondWith((async () => {
    const cached = await caches.match(key, { cacheName, ignoreVary: true });
    return cached || fetch(event.request);
  })());
});
