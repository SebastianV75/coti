import { noteClaudeKey, withoutKey } from "./ai";

/** Status of the Anthropic key for /api/health. */
export type AiStatus = "ok" | "no_key" | "key_rejected" | "unchecked";

/** Listing models validates the key and does not spend tokens. */
const MODELS = "https://api.anthropic.com/v1/models?limit=1";
/** The Docker healthcheck cuts off at 5 s: the check has to fit with room to spare. */
const WAIT_MS = 2000;
/** The healthcheck runs every 30 s: a good key is not asked about again for 10 min. */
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
    if (res.ok) {
      status = "ok";
      noteClaudeKey(apiKey, true);
    } else if (res.status === 401 || res.status === 403) {
      status = "key_rejected";
      noteClaudeKey(apiKey, false);
    }
    if (!res.ok) console.error(`[coti] healthcheck: Anthropic responded ${res.status} when checking the key`);
  } catch (err) {
    // With no network or Anthropic down, nothing is known about the key: the last known status is kept.
    console.error("[coti] healthcheck: could not check the Anthropic key:", withoutKey(String(err), apiKey));
  }
  last = { apiKey, status, until: Date.now() + (status === "ok" ? OK_TTL_MS : FAILURE_TTL_MS) };
  return status;
}

export async function aiStatusResult(): Promise<AiStatus> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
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
