import type { Shipment } from "@/lib/client/outbox";

/**
 * Which key each recorded note goes to the server with, for all the tabs of this browser.
 *
 * A note whose text was a draft before recording it has two keys: its own, and the one of the text alone, which another
 * tab may have. Going on without the voice may give the quote of either, and a tab cannot tell which one from what it
 * has in memory: another tab may have sent the same recording. So the first key a recording goes with is noted here, and
 * whoever sends it afterwards, with its voice or without it, uses that one. It is only forgotten when the server says it
 * could not hear the voice: then there is no quote with that key.
 *
 * It is in localStorage because every tab sees it at once. If the phone does not keep it, each tab uses its own key.
 */
const KEY = "coti:quote-keys";
/** As long as a draft: no tab or shipment is expected to come back later than that. */
const KEPT_MS = 30 * 24 * 3600 * 1000;

/** `attempt`: the last one with the voice. Without it the person already went on without the voice, and the key stays. */
type Sent = { business: string; id: string; key: string; at: number; attempt?: string };

function load(): Sent[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Sent[];
    return Array.isArray(saved) ? saved.filter(({ at }) => at > Date.now() - KEPT_MS) : [];
  } catch {
    return [];
  }
}

function store(all: Sent[]) {
  try {
    if (all.length > 0) localStorage.setItem(KEY, JSON.stringify(all));
    else localStorage.removeItem(KEY);
  } catch {
    // Without space or in private mode.
  }
}

/** The key to send it with now. `unheard`: what to call if the server answers that it could not hear the voice. */
export function keyToSend(business: string, { id, key, audio, voiceless, withoutVoice }: Shipment): { key: string; unheard: () => void } {
  // With a single key there is nothing to agree on. The ones saved by an earlier version have only one.
  if (!audio || !voiceless || voiceless === id) return { key, unheard: () => {} };
  const isThis = (s: Sent) => s.business === business && s.id === id;
  const all = load();
  const before = all.find(isThis);
  const attempt = withoutVoice || (before && !before.attempt) ? undefined : crypto.randomUUID();
  const sent: Sent = { business, id, key: before?.key ?? key, at: Date.now(), attempt };
  store([...all.filter((s) => !isThis(s)), sent]);
  return {
    key: sent.key,
    // Another tab may have sent it after this one, and may still be heard.
    unheard: () => void (attempt && store(load().filter((s) => !isThis(s) || s.attempt !== attempt))),
  };
}

/** Whoever deletes their work from the phone deletes this too. */
export const forgetQuoteKeys = (business: string) => store(load().filter((s) => s.business !== business));
