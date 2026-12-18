import { PostHog, type EventMessage } from "posthog-node";

let posthogServer: PostHog | null = null;

/** Los errores de Drizzle traen los parámetros de la consulta: datos del negocio y de sus clientes. */
export function sinParametros<T extends EventMessage | null>(evento: T): T {
  const lista = evento?.properties?.$exception_list as { value?: unknown }[] | undefined;
  for (const e of lista ?? []) {
    if (typeof e.value === "string") e.value = e.value.split("\nparams:")[0];
  }
  return evento;
}

/** Cliente de PostHog para el servidor, o null si no hay llave (la app sigue funcionando). */
export function getPostHogServer(): PostHog | null {
  const llave = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!llave) return null;
  posthogServer ??= new PostHog(llave, {
    host: "https://us.i.posthog.com",
    flushAt: 1,
    flushInterval: 0,
    requestTimeout: 2000,
    fetchRetryCount: 0,
    // Excepciones no capturadas y promesas rechazadas; solo en el runtime de Node.js.
    enableExceptionAutocapture: process.env.NEXT_RUNTIME === "nodejs",
    beforeSend: sinParametros,
  });
  return posthogServer;
}
