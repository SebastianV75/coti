/*
 * Service worker de Coti: solo muestra los avisos push (lib/avisos.ts) y abre la cotización al
 * tocarlos. A propósito no tiene `fetch` ni caché: Coti necesita red y una versión guardada
 * enseñaría estados y precios viejos.
 */

self.addEventListener("push", (event) => {
  let aviso = {};
  try {
    aviso = event.data?.json() ?? {};
  } catch {
    // Un mensaje ilegible se muestra igual: el navegador exige una notificación por cada push.
  }
  event.waitUntil(
    self.registration.showNotification(aviso.titulo || "Coti", {
      body: aviso.cuerpo || "Tienes una novedad en tus cotizaciones.",
      icon: "/brand/icono-192.png",
      tag: aviso.tag,
      data: { url: aviso.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let destino = new URL(event.notification.data?.url || "/", self.location.origin);
  if (destino.origin !== self.location.origin) destino = new URL("/", self.location.origin);
  event.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Si ya está abierta, se enfoca. No se navega otra ventana: podría tener algo a medio escribir.
      const abierta = ventanas.find((v) => new URL(v.url).pathname === destino.pathname);
      await (abierta ? abierta.focus() : self.clients.openWindow(destino.href));
    })()
  );
});
