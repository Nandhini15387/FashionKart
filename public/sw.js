self.addEventListener('push', (event) => {
  let payload = {};

  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {
      title: 'FashionKart',
      body: event.data ? event.data.text() : 'You have a new notification.',
    };
  }

  const title = payload.title || 'FashionKart';

  const options = {
    body: payload.body || 'You have a new notification.',
    icon: '/favicon.png',
    badge: '/favicon.png',
    data: payload.data || {},
    tag: payload.tag || 'fashionkart-notification',
    renotify: true,
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification.data || {};

  let targetPath = '/';

  if (data.screen === 'orders') {
    targetPath = '/orders';
  } else if (data.productId) {
    targetPath = `/product/${encodeURIComponent(data.productId)}`;
  }

  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin)) {
          return client.navigate(targetUrl).then((navigatedClient) => {
            return navigatedClient
              ? navigatedClient.focus()
              : client.focus();
          });
        }
      }

      return clients.openWindow(targetUrl);
    })
  );
});