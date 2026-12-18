/** Se ejecuta una vez al arrancar el servidor, antes de atender (no en el navegador ni en el build). */
export async function register() {
  // Los imports van dentro del `if` para que el bundle de edge (middleware) los elimine:
  // usan fs, red y child_process, que no existen en ese runtime.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Una línea de log hacia PostHog al arrancar; se envía en segundo plano, sin esperar.
    const { logPostHog } = await import("./lib/posthog-logs");
    logPostHog("info", "server_started", { node_env: process.env.NODE_ENV ?? "unknown" });

    const url = process.env.DATABASE_URL?.trim();
    if (url) {
      const { migrar } = await import("./lib/db/migrar");
      await migrar(url);
    }

    // Sin llave de IA nunca se transcribe; COTI_PRELOAD=0 lo apaga.
    if (!process.env.ANTHROPIC_API_KEY || process.env.COTI_PRELOAD === "0") return;
    const { warmUpTranscription } = await import("./lib/transcribe");
    void warmUpTranscription();
  }
}

/** Next.js lo llama cuando falla un Server Component, Route Handler o Server Action. */
export async function onRequestError(err: unknown) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { getPostHogServer } = await import("./lib/posthog-server");
    const posthog = getPostHogServer();
    if (!posthog) return;
    await posthog.captureExceptionImmediate(err);
  } catch {
    // Enviar analítica nunca debe romper la respuesta.
  }
}
