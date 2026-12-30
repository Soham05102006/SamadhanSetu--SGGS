// SamadhanSetu Citizen Browser Notification Service Worker

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "SamadhanSetu Update", body: event.data.text() };
  }

  const title = payload.title || "SamadhanSetu | Grievance Update";
  const body = payload.body || "There is a new update on your complaint.";
  const tag = payload.tag || "samadhansetu-citizen-alert";
  const url = payload.url || "/citizen?tab=track";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/images/landing/samadhansetu-round-logo.png",
      badge: "/brand/samadhansetu-mark.png",
      tag,
      renotify: true,
      data: { url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) ||
    "/citizen?tab=track";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client && client.url.includes(self.location.origin)) {
          return client.focus().then((focused) => {
            if (focused && "navigate" in focused) {
              return focused.navigate(targetUrl).catch(() => focused);
            }
            return focused;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
