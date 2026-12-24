// 手術碼查詢 service worker：App 外殼離線可用；資料一律走網路（App 自己會在手機上快取）。
const CACHE = 'surgcode-shell-v1';
const SHELL = ['./', 'index.html', 'manifest.json', 'data/snapshot.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return;               // 資料：直接走網路
  if (req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/data/snapshot.json')) {
    e.respondWith(fetch(req).then(r => {                       // 先網路、失敗用快取（確保更新版立即生效）
      if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req.mode === 'navigate' ? './' : req, cp)); }
      return r;
    }).catch(() => caches.match(req.mode === 'navigate' ? './' : req).then(r => r || caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(req).then(r => r || fetch(req)));
});
