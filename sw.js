/* شحات المدينة — offline shell + asset cache.
   Navigations go to the network first so a new deploy is picked up, then fall back
   to the cached shell. Assets are served from cache and refreshed in the background. */
const CACHE = 'beggar-city-shell-5';
const SHELL = ['./', './index.html', './style.css', './game.js', './net.js', './voice.js', './renderer3d.js',
  './manifest.webmanifest', './vendor/mqtt.min.js', './vendor/three.module.min.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => null))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // broker, fonts: never cache

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
      return res;
    }).catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./'))));
    return;
  }

  // Code and markup go to the network first, so a new deploy is what you get
  // next time you open the game; big assets stay cache-first for speed.
  const isCode = /\.(js|css|html|webmanifest)$/.test(url.pathname) || url.pathname.endsWith('/');
  if (isCode) {
    // no-cache: revalidate with the server, so a new deploy lands on the very
    // next open instead of sitting behind GitHub Pages' ten-minute max-age.
    e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req)));
    return;
  }

  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
