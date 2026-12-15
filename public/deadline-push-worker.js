const destinations = { agenda: '/agenda', kanban: '/kanban', chamados: '/chamados' };

self.addEventListener('push', event => {
  const notice = event.data?.json();
  if (!notice || !Object.hasOwn(destinations, notice.module)) return;
  event.waitUntil(self.registration.showNotification('DevPrado · ' + notice.label, {
    body: 'Um prazo venceu. Abra o DevPrado para ver os detalhes.',
    icon: '/favicon-96.png',
    tag: 'devprado:' + notice.tag,
    data: { route: destinations[notice.module] },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const route = event.notification.data?.route;
  if (!Object.values(destinations).includes(route)) return;
  event.waitUntil(self.clients.openWindow(new URL(route, self.location.origin).href));
});
