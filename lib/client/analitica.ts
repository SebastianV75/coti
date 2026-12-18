import type { CaptureOptions, PostHog } from "posthog-js";

/**
 * Los eventos del embudo y quién los hace. posthog-js se descarga aparte y solo con llave
 * (instrumentation-client.ts); lo que se pida antes espera en fila, y sin llave no pasa nada.
 * Nunca se manda contenido de las cotizaciones ni datos de personas: solo cantidades, estados
 * y tipos de error.
 */

export type Evento =
  | "quote_generated"
  | "quote_generation_failed"
  | "quote_link_copied"
  | "quote_status_changed"
  | "onboarding_completed";

let cliente: Promise<PostHog> | undefined;

export function usarPostHog(cargando: Promise<PostHog>) {
  cliente = cargando;
}

/** Que PostHog no cargue o falle nunca se nota en la app. */
function conPostHog(hacer: (posthog: PostHog) => void) {
  void cliente?.then(hacer).catch(() => {});
}

export function registrar(evento: Evento, propiedades?: Record<string, unknown>, opciones?: CaptureOptions) {
  conPostHog((posthog) => posthog.capture(evento, propiedades, opciones));
}

/** Solo el id del usuario: ni correo ni nombre. */
export function identificar(usuarioId: string) {
  conPostHog((posthog) => {
    if (posthog.get_distinct_id() === usuarioId) return;
    // Otra cuenta en el mismo navegador (la sesión venció sin "Cerrar sesión"): no mezclarlas.
    if (posthog.get_property("$user_state") === "identified") posthog.reset();
    posthog.identify(usuarioId);
  });
}

export function olvidarUsuario() {
  conPostHog((posthog) => posthog.reset());
}

/** Tipo de falla al generar, por el código HTTP. Sin código: no hubo conexión. */
export function tipoDeError(status?: number): string {
  if (status === undefined) return "network";
  if (status === 401) return "session";
  if (status === 413) return "too_large";
  if (status === 429) return "rate_limit";
  if (status === 503) return "unavailable";
  if (status >= 500) return "server";
  // Un 200 que no trae la cotización.
  return status < 400 ? "bad_response" : "request";
}
