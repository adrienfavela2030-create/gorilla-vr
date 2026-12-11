const CACHE = 'shush-v4';
const LOCAL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/game.css',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './js/main.js',
  './js/api.js',
  './js/audio.js',
  './js/auth.js',
  './js/collision.js',
  './js/computer.js',
  './js/gore.js',
  './js/items.js',
  './js/logo.js',
  './js/maps.js',
  './js/monsters.js',
  './js/net.js',
  './js/npcs.js',
  './js/owner.js',
  './js/panel.js',
  './js/player.js',
  './js/profile.js',
  './js/props.js',
  './js/roles.js',
  './js/rooms.js',
  './js/round.js',
  './js/state.js',
  './js/ui.js',
  './js/util.js',
  './js/widgets.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(LOCAL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
  );
});
