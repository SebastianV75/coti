/** Se ejecuta una vez al arrancar el servidor, antes de atender (no en el navegador ni en el build). */
export async function register() {
  // Los imports van dentro del `if` para que el bundle de edge (middleware) los elimine:
  // usan fs, red y child_process, que no existen en ese runtime.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Las rutas atrapan sus errores (lib/errors.ts) y onRequestError no los ve: se avisan aquí.
    // Va por globalThis porque lib/errors.ts también llega al navegador y no puede importar posthog-node.
    const { getPostHogServer } = await import("./lib/posthog-server");
    globalThis.cotiReportError = (err) => getPostHogServer()?.captureException(err);

    const url = process.env.DATABASE_URL?.trim();
    if (url) {
      const { runMigrations } = await import("./lib/db/migrate");
      await runMigrations(url);
    }

    // Sin llave de IA nunca se transcribe; COTI_PRELOAD=0 lo apaga.
    if (!process.env.ANTHROPIC_API_KEY || process.env.COTI_PRELOAD === "0") return;
    const { warmUpTranscription } = await import("./lib/transcribe");
    void warmUpTranscription();
  }
}

/** Next.js lo llama cuando falla un Server Component, Route Handler o Server Action sin atrapar. */
export async function onRequestError(err: unknown) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { getPostHogServer } = await import("./lib/posthog-server");
    await getPostHogServer()?.captureExceptionImmediate(err);
  } catch {
    // Enviar analítica nunca debe romper la respuesta.
  }
}
