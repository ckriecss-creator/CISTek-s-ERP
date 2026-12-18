self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(event.notification?.data?.url || '/');
        }
        return undefined;
      })
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data && data.type === 'SHOW_NOTIFICATION') {
    const durationMs = Math.max(3, Math.min(60, Number(data.durationSeconds || 10))) * 1000;
    const tag = data.tag || `cistek-${Date.now()}`;
    event.waitUntil(
      self.registration.showNotification(data.title || 'CISTek ERP', {
        body: data.body || '',
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        vibrate: data.vibrate || [280, 100, 280, 100, 420],
        renotify: true,
        silent: false,
        requireInteraction: true,
        timestamp: Date.now(),
        tag,
        data: { url: '/', tag },
      }).then(() => {
        if (!data.keepForever) {
          setTimeout(() => {
            self.registration.getNotifications({ tag }).then((list) => {
              list.forEach((n) => n.close());
            }).catch(() => {});
          }, durationMs);
        }
      })
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Alerta CISTek ERP',
    body: 'Tienes una nueva notificación operativa.',
    tag: 'cistek-push',
    vibrate: [320, 120, 320, 120, 480],
    durationSeconds: 10,
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    // Use fallback payload
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      vibrate: payload.vibrate,
      renotify: true,
      silent: false,
      requireInteraction: true,
      timestamp: Date.now(),
      tag: payload.tag,
      data: { url: '/', tag: payload.tag },
    })
  );
});
