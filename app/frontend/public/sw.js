/* 1inch Reward service worker: offline shell, push delivery, notification clicks. */

const CACHE_NAME = '1inch-reward-shell-v4';
const SHELL_ASSETS = ['/', '/index.html', '/manifest.webmanifest', '/offline.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Navigations: network first so fresh app code wins, cached shell as fallback.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html');
          return cached || caches.match('/offline.html');
        })
    );
    return;
  }

  // Static assets: cache first for a fast cold start.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
    })
  );
});

function showIncoming(data) {
  const title = data.title || '1inch Reward';
  const body = data.body || 'You have a new update.';
  const link = data.link || '/';
  return self.registration.showNotification(title, {
    body,
    icon: '/icons/app-icon-192.png',
    badge: '/icons/app-icon-192.png',
    tag: data.tag || `reward-${Date.now()}`,
    renotify: true,
    vibrate: [90, 40, 90],
    data: { link },
  });
}

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch (error) {
      payload = { title: '1inch Reward', body: event.data.text() };
    }
  }
  event.waitUntil(showIncoming(payload));
});

// Lets an open tab raise a device notification for freshly polled items.
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'LOCAL_NOTIFY') {
    event.waitUntil(showIncoming(data.payload || {}));
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(link).catch(() => undefined);
          return client.focus();
        }
      }
      return self.clients.openWindow(link);
    })
  );
});