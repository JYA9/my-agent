// Only installation assets may be reused. Never store pages, settings or API responses.
const cacheName = 'nalssi-assets-v1';
const icons = ['/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(icons)));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('nalssi-assets-') && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const {request} = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;
  if (icons.includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(request)) || fetch(request)));
  } else if (request.mode === 'navigate' && ['/', '/index.html'].includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => new Response(
      '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>nalssi</title><body style="padding:8%;background:#f4f1ea;color:#3c5a4c"><h1>nalssi</h1><p>인터넷에 연결하면 새 예보를 확인할 수 있어요.</p><a href="/">다시 불러오기</a></body></html>',
      {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
    )));
  }
});
self.addEventListener('push',event=>{
  const m=event.data?.json()||{};
  event.waitUntil(self.registration.showNotification(m.title||'nalssi',{body:m.body,tag:m.tag,icon:'/icon-192.png',renotify:false}));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();event.waitUntil(clients.openWindow('/'));
});
