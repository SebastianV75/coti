/**
 * Error con código HTTP y mensaje seguro para mostrar al usuario.
 * Todo lo que no sea un AppError se trata como falla interna y no se filtra.
 */
export class AppError extends Error {
  readonly status: number;
  /** Cabeceras extra de la respuesta (p. ej. Retry-After en un 429). */
  readonly headers?: Record<string, string>;
  constructor(message: string, status = 500, headers?: Record<string, string>) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.headers = headers;
  }
}

/** Falla de la IA o de un servicio externo (502 si respondió mal, 503 si no está disponible, 504 si tardó demasiado). */
export class AiError extends AppError {
  /** true si repetir la llamada una vez tiene sentido (saturación, 5xx, red). */
  readonly retryable: boolean;
  constructor(message: string, status: 502 | 503 | 504 = 502, retryable = false) {
    super(message, status);
    this.name = "AiError";
    this.retryable = retryable;
  }
}

export const INTERNAL_MESSAGE = "Algo salió mal de nuestro lado. Inténtalo de nuevo en un momento.";

/**
 * Respuesta de error uniforme: `{ error: string }`. Con `Response` y no `NextResponse`: lib/schemas.ts
 * llega al navegador, y `next/server` sumaba 26 kB a la pantalla de cotización.
 *
 * 502 y 504 salen como 500: Cloudflare cambia el cuerpo de esos dos por su propia página y la
 * persona no vería el mensaje.
 */
export function errorResponse(message: string, status: number, headers?: Record<string, string>) {
  const visible = status === 502 || status === 504 ? 500 : status;
  return Response.json({ error: message }, { status: visible, headers });
}

declare global {
  /** Lo pone instrumentation.ts en el servidor para mandar las fallas internas a PostHog. */
  var cotiReportarError: ((err: unknown) => void) | undefined;
}

/** Convierte cualquier excepción en una respuesta segura (sin stack ni rutas internas). */
export function toErrorResponse(err: unknown, context = "api") {
  if (err instanceof AppError) return errorResponse(err.message, err.status, err.headers);
  console.error(`[coti] error en ${context}:`, err);
  globalThis.cotiReportarError?.(err);
  return errorResponse(INTERNAL_MESSAGE, 500);
}
