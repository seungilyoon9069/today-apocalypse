/* 투데이 아포칼립스 — 모바일 PWA 서비스 워커 (가벼운 버전)
 *
 * - 설치 가능 조건(오프라인에서도 껍데기가 뜨는 수준)만 채웁니다.
 * - 게임 그림은 수백 장이라 처음에 다 받아 두지 않고, 한 번 쓴 것만 조금씩 저장합니다.
 */
const CACHE = 'ta-mobile-v15';   // 2026-12-02: char1~5 45도 대기 자세 + 모든 펫 마지막 이동 방향 유지
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './version.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './lib/three.min.js',
  './char-rig.js'
];
const RUNTIME_MAX = 260;                 // 저장해 둘 그림/파일 개수 상한 (용량 보호)

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(CORE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') { try { self.skipWaiting(); } catch (err) {} }
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length <= RUNTIME_MAX) return;
  for (const req of keys.slice(0, keys.length - RUNTIME_MAX)) await cache.delete(req);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 버전 파일은 항상 네트워크에서 새로 (새 배포 감지용)
  if (url.pathname.endsWith('/version.json')) {
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.match(req)));
    return;
  }

  // 화면(HTML)은 네트워크 우선 — 새로 올린 파일이 바로 보이게
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  // 그림·스크립트·데이터는 저장된 게 있으면 바로, 없으면 받아서 저장
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy).then(() => trim(c))).catch(() => {});
        }
        return res;
      });
    })
  );
});
