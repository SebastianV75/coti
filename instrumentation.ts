/** Runs once when the server starts, before serving (not in the browser or at build time). */
export async function register() {
  // The imports go inside the `if` so the edge bundle (middleware) drops them:
  // they use fs, network and child_process, which do not exist in that runtime.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Routes catch their errors (lib/errors.ts) and onRequestError does not see them: they are reported here.
    // It goes through globalThis because lib/errors.ts also reaches the browser and cannot import posthog-node.
    const { getPostHogServer } = await import("./lib/posthog-server");
    globalThis.cotiReportError = (err) => getPostHogServer()?.captureException(err);

    const url = process.env.DATABASE_URL?.trim();
    if (url) {
      const { runMigrations } = await import("./lib/db/migrate");
      await runMigrations(url);
    }

    // Without an AI key nothing is ever transcribed; COTI_PRELOAD=0 turns it off.
    if (!process.env.ANTHROPIC_API_KEY || process.env.COTI_PRELOAD === "0") return;
    const { warmUpTranscription } = await import("./lib/transcribe");
    void warmUpTranscription();
  }
}

/** Next.js calls it when a Server Component, Route Handler or Server Action fails without being caught. */
export async function onRequestError(err: unknown) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { getPostHogServer } = await import("./lib/posthog-server");
    await getPostHogServer()?.captureExceptionImmediate(err);
  } catch {
    // Sending analytics must never break the response.
  }
}
