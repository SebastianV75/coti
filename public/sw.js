/*
 * Coti's service worker: it only shows push notifications (lib/notifications.ts) and opens the quote
 * when they are tapped. It has no `fetch` handler or cache on purpose: Coti needs the network, and a
 * saved version would show old statuses and prices.
 */

self.addEventListener("push", (event) => {
  let notice = {};
  try {
    notice = event.data?.json() ?? {};
  } catch {
    // An unreadable message is shown anyway: the browser requires one notification per push.
  }
  event.waitUntil(
    self.registration.showNotification(notice.title || "Coti", {
      body: notice.body || "Tienes una novedad en tus cotizaciones.",
      icon: "/brand/icono-192.png",
      tag: notice.tag,
      data: { url: notice.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let target = new URL(event.notification.data?.url || "/", self.location.origin);
  if (target.origin !== self.location.origin) target = new URL("/", self.location.origin);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // If it is already open, it is focused. Other windows are not navigated: they could have unsaved input.
      const open = windows.find((w) => new URL(w.url).pathname === target.pathname);
      await (open ? open.focus() : self.clients.openWindow(target.href));
    })()
  );
});
