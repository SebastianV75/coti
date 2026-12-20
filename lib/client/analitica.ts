import type { CaptureOptions, PostHog } from "posthog-js";

/**
 * Los eventos del embudo y quién los hace. posthog-js se descarga aparte y solo con llave
 * (instrumentation-client.ts); lo que se pida antes espera en fila, y sin llave no pasa nada.
 * Nunca se manda contenido de las cotizaciones ni datos de personas: solo cantidades, estados
 * y tipos de error.
 */

export type Event =
  | "quote_generated"
  | "quote_generation_failed"
  | "quote_link_copied"
  | "quote_status_changed"
  | "onboarding_completed";

let client: Promise<PostHog> | undefined;

export function setPostHogClient(loading: Promise<PostHog>) {
  client = loading;
}

/** Que PostHog no cargue o falle nunca se nota en la app. */
function withPostHog(doIt: (posthog: PostHog) => void) {
  void client?.then(doIt).catch(() => {});
}

export function track(event: Event, properties?: Record<string, unknown>, options?: CaptureOptions) {
  withPostHog((posthog) => posthog.capture(event, properties, options));
}

/** Solo el id del usuario: ni correo ni nombre. */
export function identify(userId: string) {
  withPostHog((posthog) => {
    if (posthog.get_distinct_id() === userId) return;
    // Otra cuenta en el mismo navegador (la sesión venció sin "Cerrar sesión"): no mezclarlas.
    if (posthog.get_property("$user_state") === "identified") posthog.reset();
    posthog.identify(userId);
  });
}

export function forgetUser() {
  withPostHog((posthog) => posthog.reset());
}

/** Tipo de falla al generar, por el código HTTP. Sin código: no hubo conexión. */
export function errorType(status?: number): string {
  if (status === undefined) return "network";
  if (status === 401) return "session";
  if (status === 413) return "too_large";
  if (status === 429) return "rate_limit";
  if (status === 503) return "unavailable";
  if (status >= 500) return "server";
  // Un 200 que no trae la cotización.
  return status < 400 ? "bad_response" : "request";
}
