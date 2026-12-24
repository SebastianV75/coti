/**
 * Cloud transcription with Groq (Whisper large-v3-turbo) through its OpenAI-compatible
 * endpoint. No dependencies: just fetch + FormData.
 */
export const GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
export const GROQ_MODEL = "whisper-large-v3-turbo";
export const GROQ_TIMEOUT_MS = 30_000;
const RETRY_DELAY_MS = 800;
/**
 * Trade vocabulary for Whisper: without it it writes "gridetas" for "grietas".
 * No numbers or names: if the audio is silent and Whisper repeats the
 * prompt, a made-up phone number or client cannot come out (and it is discarded below).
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

/** Groq answered, but not with a transcript. */
export class GroqError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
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
      throw new Error("Groq took too long to transcribe");
    }
    throw new Error(`Could not connect to Groq: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Returns the transcribed text ("" if there is no voice). Retries once on
 * 429 or 5xx. Throws Error with a clear message if Groq does not respond properly.
 */
export async function transcribeWithGroq(buffer: Buffer, mimeType: string): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) throw new Error("GROQ_API_KEY is missing");

  let res = await request(apiKey, buffer, mimeType);
  if (res.status === 429 || res.status >= 500) {
    await new Promise((resolve) => setTimeout(resolve, retryDelay(res)));
    res = await request(apiKey, buffer, mimeType);
  }

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new GroqError("Groq rejected the API key (invalid GROQ_API_KEY)", res.status);
    if (res.status === 429) throw new GroqError("Groq reached its usage limit (429)", 429);
    const detail = await errorDetail(res);
    throw new GroqError(`Groq responded ${res.status}${detail ? `: ${detail}` : ""}`, res.status);
  }

  let data: { text?: unknown };
  try {
    data = (await res.json()) as { text?: unknown };
  } catch {
    throw new Error("Groq returned a response that could not be read");
  }
  const text = typeof data.text === "string" ? data.text.trim() : "";
  // With silent audio Whisper sometimes returns the prompt itself: that is not voice.
  // Only a long chunk counts as an echo: a short note like "grietas" is voice.
  return text.length >= 40 && GROQ_PROMPT.includes(text) ? "" : text;
}
