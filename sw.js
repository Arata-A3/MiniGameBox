// ページ類はネットワーク優先（ブラウザの保存分も使わない）。通信できないときだけ保存分を返す。
const CACHE = 'minigamebox-v6';
const V = '0.8';   // version.json と同じ版
const FILES = ['./', 'index.html', ...['css/style.css', 'js/version-history.js', 'js/core.js', 'js/hilo.js', 'js/treasure.js', 'js/pusher.js', 'js/crane.js', 'js/app.js', 'version.json', 'icon.svg', 'manifest.webmanifest'].map(f => f + '?v=' + V)];

self.addEventListener('install', (e) => {
    e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
// 同じドメイン（arata-a3.github.io）のほかのアプリや PPP と保存場所を共有しているので、自分の名前で始まる古い保存だけを消す
self.addEventListener('activate', (e) => {
    e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('minigamebox-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
    const fresh = req.mode === 'navigate' ? new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : new Request(req, { cache: 'no-cache' });
    e.respondWith(fetch(fresh).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })));
});
