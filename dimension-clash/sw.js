/* Dimension Clash — offline cache (bump CACHE to publish an update) */
const CACHE = 'dimension-clash-v4';
const CORE = [
  './',
  'index.html',
  'css/style.css',
  'js/data.js',
  'js/state.js',
  'js/audio.js',
  'js/fx3d.js',
  'js/battle.js',
  'js/ui.js',
  'js/main.js',
  'vendor/three.min.js',
  'manifest.webmanifest',
  'assets/bg_lobby.webp',
  'assets/boss_ruin.webp',
  'assets/hero_street.webp',
  'assets/hero_tide.webp',
  'assets/hero_ranger.webp',
  'assets/hero_arcane.webp',
  'assets/hero_bloodblade.webp',
  'assets/hero_tiger.webp',
  'assets/hero_paladin.webp',
  'assets/hero_mecha.webp',
  'assets/hero_hunter.webp',
  'assets/hero_primal.webp',
  'assets/hero_pearl.webp',
  'assets/hero_gnome.webp',
  'assets/hero_mutant.webp'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      return res;
    }).catch(() => hit))
  );
});
