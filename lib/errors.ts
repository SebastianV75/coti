/**
 * Error with an HTTP code and a message that is safe to show to the user.
 * Anything that is not an AppError is treated as an internal failure and is not leaked.
 */
export class AppError extends Error {
  readonly status: number;
  /** Extra response headers (e.g. Retry-After on a 429). */
  readonly headers?: Record<string, string>;
  constructor(message: string, status = 500, headers?: Record<string, string>) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.headers = headers;
  }
}

/** Failure of the AI or an external service (502 if it answered badly, 503 if unavailable, 504 if it took too long). */
export class AiError extends AppError {
  /** true if repeating the call once makes sense (overload, 5xx, network). */
  readonly retryable: boolean;
  constructor(message: string, status: 502 | 503 | 504 = 502, retryable = false) {
    super(message, status);
    this.name = "AiError";
    this.retryable = retryable;
  }
}

/** The AI refused Coti's key: only Coti can fix it, so sending it again on its own does not help and it spends no use. */
export class AiKeyError extends AiError {
  constructor() {
    super("La IA de Coti no está disponible por una falla nuestra. Este intento no te contó. Inténtalo más tarde.", 502);
    this.name = "AiKeyError";
  }
}

/** The voice note could not be heard. The screen offers to try again or, if there is something else, to go on without it. */
export class VoiceError extends AppError {
  constructor(message: string, status: 422 | 502 | 503) {
    super(message, status);
    this.name = "VoiceError";
  }
}

export const INTERNAL_MESSAGE = "Algo salió mal de nuestro lado. Inténtalo de nuevo en un momento.";

/**
 * Uniform error response: `{ error: string }`, plus `voice: true` if what failed was hearing the voice note. With `Response` and not `NextResponse`: lib/schemas.ts
 * reaches the browser, and `next/server` added 26 kB to the quote screen.
 *
 * 502 and 504 go out as 500: Cloudflare replaces the body of those two with its own page and the
 * person would not see the message.
 */
export function errorResponse(message: string, status: number, headers?: Record<string, string>, extra?: { voice: true }) {
  const visible = status === 502 || status === 504 ? 500 : status;
  return Response.json({ error: message, ...extra }, { status: visible, headers });
}

declare global {
  /** instrumentation.ts sets it on the server to send internal failures to PostHog. */
  var cotiReportError: ((err: unknown) => void) | undefined;
}

/**
 * What goes to the server log. Drizzle errors carry the query parameters (client names, phones, notes) in the
 * message, the stack and `params`, and the Postgres cause repeats values in `detail`: only the query and the reason stay.
 */
export function loggable(err: unknown): unknown {
  if (!(err instanceof Error) || !("query" in err && "params" in err)) return err;
  const cause = err.cause as { code?: string; message?: string } | undefined;
  const at = err.stack?.indexOf(err.message) ?? -1;
  const frames = at < 0 ? "" : err.stack!.slice(at + err.message.length);
  return `Failed query: ${err.query} (${[cause?.code, cause?.message].filter(Boolean).join(" ")})${frames}`;
}

/** Converts any exception into a safe response (no stack or internal paths). */
export function toErrorResponse(err: unknown, context = "api") {
  if (err instanceof AppError) return errorResponse(err.message, err.status, err.headers, err instanceof VoiceError ? { voice: true } : undefined);
  console.error(`[coti] error in ${context}:`, loggable(err));
  globalThis.cotiReportError?.(err);
  return errorResponse(INTERNAL_MESSAGE, 500);
}
