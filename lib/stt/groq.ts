/**
 * Transcripción en la nube con Groq (Whisper large-v3-turbo) por su endpoint
 * compatible con OpenAI. Sin dependencias: solo fetch + FormData.
 */
export const GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
export const GROQ_MODEL = "whisper-large-v3-turbo";
export const GROQ_TIMEOUT_MS = 30_000;
const RETRY_DELAY_MS = 800;
/**
 * Vocabulario del oficio para Whisper: sin él escribe "gridetas" por "grietas".
 * Sin números ni nombres: si el audio viene en silencio y Whisper repite el
 * prompt, no puede salir un teléfono o un cliente inventado (y se descarta abajo).
 */
export const GROQ_PROMPT =
  "Nota de voz de un contratista: impermeabilización de azotea, grietas y fisuras, tinaco, bajada de agua, metros cuadrados, metros lineales, pintura, resane, plomería, electricidad, albañilería.";
const MAX_RETRY_DELAY_MS = 3_000;

const EXTENSIONS: [string, string][] = [
  ["webm", "webm"],
  ["ogg", "ogg"],
  ["mp4", "m4a"],
  ["m4a", "m4a"],
  ["mp3", "mp3"],
  ["mpeg", "mp3"],
  ["wav", "wav"],
  ["flac", "flac"],
];

function extensionFor(mimeType: string): string {
  const mime = mimeType.toLowerCase();
  return EXTENSIONS.find(([key]) => mime.includes(key))?.[1] ?? "webm";
}

export function groqConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

function retryDelay(res: Response): number {
  const seconds = Number(res.headers.get("retry-after"));
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS);
  return RETRY_DELAY_MS;
}

async function errorDetail(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message ?? "";
  } catch {
    return "";
  }
}

async function request(apiKey: string, buffer: Buffer, mimeType: string): Promise<Response> {
  const form = new FormData();
  const type = mimeType.split(";")[0].trim() || "audio/webm";
  form.append("file", new Blob([new Uint8Array(buffer)], { type }), `nota.${extensionFor(mimeType)}`);
  form.append("model", GROQ_MODEL);
  form.append("language", "es");
  form.append("response_format", "json");
  form.append("temperature", "0");
  form.append("prompt", GROQ_PROMPT);
  try {
    return await fetch(GROQ_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(GROQ_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new Error("Groq tardó demasiado en transcribir");
    }
    throw new Error(`No pude conectar con Groq: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Devuelve el texto transcrito ("" si no hay voz). Reintenta una vez ante
 * 429 o 5xx. Lanza Error con un mensaje claro si Groq no responde bien.
 */
export async function transcribeWithGroq(buffer: Buffer, mimeType: string): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) throw new Error("Falta GROQ_API_KEY");

  let res = await request(apiKey, buffer, mimeType);
  if (res.status === 429 || res.status >= 500) {
    await new Promise((resolve) => setTimeout(resolve, retryDelay(res)));
    res = await request(apiKey, buffer, mimeType);
  }

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new Error("Groq rechazó la llave (GROQ_API_KEY inválida)");
    if (res.status === 429) throw new Error("Groq alcanzó su límite de uso (429)");
    const detail = await errorDetail(res);
    throw new Error(`Groq respondió ${res.status}${detail ? `: ${detail}` : ""}`);
  }

  let data: { text?: unknown };
  try {
    data = (await res.json()) as { text?: unknown };
  } catch {
    throw new Error("Groq devolvió una respuesta que no pude leer");
  }
  const text = typeof data.text === "string" ? data.text.trim() : "";
  // Con audio en silencio Whisper a veces devuelve el propio prompt: eso no es voz.
  // Solo cuenta como eco un trozo largo: una nota corta como "grietas" sí es voz.
  return text.length >= 40 && GROQ_PROMPT.includes(text) ? "" : text;
}
