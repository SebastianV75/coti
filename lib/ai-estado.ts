/** Estado de la llave de Anthropic para /api/health. */
export type EstadoIA = "ok" | "sin_llave" | "llave_rechazada" | "sin_comprobar";

/** Listar modelos valida la llave y no gasta tokens. */
const MODELOS = "https://api.anthropic.com/v1/models?limit=1";
/** El healthcheck de Docker corta a los 5 s: la comprobación tiene que caber de sobra. */
const ESPERA_MS = 2000;
/** El healthcheck corre cada 30 s: una llave buena no se vuelve a preguntar en 10 min. */
const VIGENCIA_OK_MS = 10 * 60_000;
const VIGENCIA_FALLA_MS = 60_000;

let ultimo: { llave: string; estado: EstadoIA; hasta: number } | null = null;
let enCurso: { llave: string; promesa: Promise<EstadoIA> } | null = null;

async function comprobar(llave: string): Promise<EstadoIA> {
  const previo = ultimo?.llave === llave ? ultimo.estado : "sin_comprobar";
  let estado = previo;
  try {
    const res = await fetch(MODELOS, {
      headers: { "x-api-key": llave, "anthropic-version": "2023-06-01" },
      cache: "no-store",
      signal: AbortSignal.timeout(ESPERA_MS),
    });
    if (res.ok) estado = "ok";
    else if (res.status === 401 || res.status === 403) estado = "llave_rechazada";
    if (!res.ok) console.error(`[coti] healthcheck: Anthropic respondió ${res.status} al comprobar la llave`);
  } catch (err) {
    // Sin red o Anthropic caído no dice nada de la llave: se conserva lo último que se supo.
    console.error("[coti] healthcheck: no se pudo comprobar la llave de Anthropic:", err instanceof Error ? err.message : err);
  }
  ultimo = { llave, estado, hasta: Date.now() + (estado === "ok" ? VIGENCIA_OK_MS : VIGENCIA_FALLA_MS) };
  return estado;
}

export async function estadoIA(): Promise<EstadoIA> {
  const llave = process.env.ANTHROPIC_API_KEY;
  if (!llave) return "sin_llave";
  if (ultimo?.llave === llave && Date.now() < ultimo.hasta) return ultimo.estado;
  if (enCurso?.llave !== llave) {
    const promesa = comprobar(llave).finally(() => {
      if (enCurso?.promesa === promesa) enCurso = null;
    });
    enCurso = { llave, promesa };
  }
  return enCurso!.promesa;
}
