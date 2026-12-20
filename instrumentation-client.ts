/** Se ejecuta en el navegador antes de hidratar. Analítica, grabación de sesiones y errores. */
import { setPostHogClient } from "@/lib/client/analitica";
import { cleanProperties, hideAttribute, noIds } from "@/lib/client/analitica-privacidad";

// Se fija al construir la imagen. Sin llave (desarrollo local, pruebas) no se inicia nada.
const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;

if (apiKey) {
  // Aparte del primer paquete: pesa más que todo el JS compartido de Coti.
  setPostHogClient(
    import("posthog-js").then(({ default: posthog }) => {
      posthog.init(apiKey, {
        // Proxy propio (next.config.ts): mismo origen, así la CSP no cambia.
        api_host: "/ingest",
        // Coti no usa feature flags, y su petición (/flags) lleva la primera URL visitada
        // (con el id de la cotización) sin pasar por before_send.
        advanced_disable_feature_flags: true,
        ui_host: "https://us.posthog.com",
        defaults: "2026-05-30",
        capture_exceptions: true,
        // Los clics automáticos van sin texto ni atributos: traen nombres, montos y links de WhatsApp.
        mask_all_text: true,
        mask_all_element_attributes: true,
        before_send: (event) =>
          event && {
            ...event,
            properties: cleanProperties(event.properties),
            $set: cleanProperties(event.$set),
            $set_once: cleanProperties(event.$set_once),
          },
        // Consola, cuerpos, cabeceras y canvas quedan apagados aunque se activen en el panel.
        enable_recording_console_log: false,
        session_recording: {
          maskAllInputs: true,
          // Lo que se oculta se marca con la clase ph-mask. Además, el título de la pestaña y el
          // aviso de cambio de página de Next repiten el nombre del cliente.
          maskTextClass: "ph-mask",
          maskTextSelector: "title, #__next-route-announcer__",
          maskAttributeFn: (name, value) => hideAttribute(name, value, window.location.origin),
          maskCapturedNetworkRequestFn: (httpRequest) => ({ ...httpRequest, name: httpRequest.name && noIds(httpRequest.name) }),
          recordHeaders: false,
          recordBody: false,
          captureJsonLd: false,
          captureCanvas: { recordCanvas: false },
        },
      });
      return posthog;
    })
  );
}
