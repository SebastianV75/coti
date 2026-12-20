/** Estado de la llave de Anthropic para /api/health. */
export type AiStatus = "ok" | "no_key" | "key_rejected" | "unchecked";

/** Listar modelos valida la llave y no gasta tokens. */
const MODELS = "https://api.anthropic.com/v1/models?limit=1";
/** El healthcheck de Docker corta a los 5 s: la comprobación tiene que caber de sobra. */
const WAIT_MS = 2000;
/** El healthcheck corre cada 30 s: una llave buena no se vuelve a preguntar en 10 min. */
const OK_TTL_MS = 10 * 60_000;
const FAILURE_TTL_MS = 60_000;

let last: { apiKey: string; status: AiStatus; until: number } | null = null;
let inProgress: { apiKey: string; promise: Promise<AiStatus> } | null = null;

async function check(apiKey: string): Promise<AiStatus> {
  const prior = last?.apiKey === apiKey ? last.status : "unchecked";
  let status = prior;
  try {
    const res = await fetch(MODELS, {
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      cache: "no-store",
      signal: AbortSignal.timeout(WAIT_MS),
    });
    if (res.ok) status = "ok";
    else if (res.status === 401 || res.status === 403) status = "key_rejected";
    if (!res.ok) console.error(`[coti] healthcheck: Anthropic respondió ${res.status} al comprobar la llave`);
  } catch (err) {
    // Sin red o Anthropic caído no dice nada de la llave: se conserva lo último que se supo.
    console.error("[coti] healthcheck: no se pudo comprobar la llave de Anthropic:", err instanceof Error ? err.message : err);
  }
  last = { apiKey, status, until: Date.now() + (status === "ok" ? OK_TTL_MS : FAILURE_TTL_MS) };
  return status;
}

export async function aiStatusResult(): Promise<AiStatus> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return "no_key";
  if (last?.apiKey === apiKey && Date.now() < last.until) return last.status;
  if (inProgress?.apiKey !== apiKey) {
    const promise = check(apiKey).finally(() => {
      if (inProgress?.promise === promise) inProgress = null;
    });
    inProgress = { apiKey, promise };
  }
  return inProgress!.promise;
}
