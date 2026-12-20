import { track } from "@/lib/client/analytics";
import { readAll, write } from "@/lib/client/local-db";
import type { Quote } from "@/lib/types";

/**
 * Quotes on their way to the server. Each one is saved on the phone before it is sent and deleted when its quote
 * arrives, so closing the app or losing signal halfway loses nothing. It is resent when signal returns, when coming
 * back to the app and every RETRY_MS. The `key` travels on every attempt and the server builds a single quote per key.
 *
 * It lives outside the components because it keeps sending while the person is on another screen.
 */

export type Shipment = {
  key: string;
  createdAt: number;
  photos: File[];
  audio: Blob | null;
  seconds: number;
  note: string;
  example: boolean;
};

export type Pending = Shipment & {
  sending: boolean;
  /** The server answered that it cannot: it is not resent on its own. `fixable`: changing what was captured may help. */
  failure?: { message: string; fixable: boolean };
  /** This phone did not let it be saved: it is lost if the app is closed. */
  unsaved?: boolean;
};

export type Outcome =
  | { type: "ready"; quote: Quote; demo: boolean }
  | { type: "rejected"; message: string; status: number }
  | { type: "offline" };

/** Each one can weigh a few MB. */
export const MAX_PENDING = 10;
/** The phone may believe it has signal when it does not, and then nobody announces that it returned. */
export const RETRY_MS = 30_000;

const NONE: Pending[] = [];
let owner: string | null = null;
let items: Pending[] = NONE;
/** The one the new quote screen is showing: that screen tells its result. */
let foreground: string | null = null;
let visible: Pending[] = NONE;
let onReady: ((quote: Quote) => void) | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let flushing = false;
const inFlight = new Map<string, Promise<Outcome>>();
const listeners = new Set<() => void>();

function update(next: Pending[]) {
  items = next;
  visible = items.filter((i) => i.key !== foreground);
  listeners.forEach((notify) => notify());
}
const change = (key: string, changes: Partial<Pending>) =>
  update(items.map((i) => (i.key === key ? { ...i, ...changes } : i)));

export const subscribePending = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};
/** The ones waiting, without the one the new quote screen is showing. */
export const getPending = () => visible;
export const getNonePending = () => NONE;

const recordKey = (business: string, key: string) => `outbox/${business}/${key}`;

const onReturn = () => {
  if (document.visibilityState === "visible") void flush();
};

/** Loads what was left waiting by this business and starts sending it. `ready` tells about the quotes nobody is looking at. */
export async function openOutbox(business: string, ready: (quote: Quote) => void): Promise<void> {
  onReady = ready;
  if (owner === business) return;
  owner = business;
  update(NONE);
  window.addEventListener("online", onReturn);
  document.addEventListener("visibilitychange", onReturn);
  const saved = await readAll(recordKey(business, "")).catch(() => []);
  if (owner !== business) return;
  const loaded = saved
    .map(([, value]) => ({ ...(value as Shipment), sending: false }))
    .filter((s) => !items.some((i) => i.key === s.key));
  update([...loaded, ...items].sort((a, b) => a.createdAt - b.createdAt));
  await flush();
}

/** Sends what the new quote screen just captured. Without signal it stays waiting. */
export function send(business: string, shipment: Shipment): Promise<Outcome> {
  owner ??= business;
  foreground = shipment.key;
  update([...items.filter((i) => i.key !== shipment.key), { ...shipment, sending: true }]);
  write([[recordKey(business, shipment.key), shipment]]).catch(() => change(shipment.key, { unsaved: true }));
  return deliver(shipment.key);
}

/** The new quote screen stopped showing its shipment: from here on it is like the others. */
export function release() {
  foreground = null;
  update(items);
}

/**
 * Deletes it from the phone first and only then from the screen: if the delete were still pending when the page
 * closes or reloads, the quote would come back.
 */
export async function discard(key: string): Promise<void> {
  if (owner) await write([[recordKey(owner, key), undefined]]).catch(() => {});
  update(items.filter((i) => i.key !== key));
}

/** One attempt. If there is already one under way, it is that one. */
export function deliver(key: string): Promise<Outcome> {
  const current = inFlight.get(key);
  if (current) return current;
  const attempt = attemptOf(key).finally(() => inFlight.delete(key));
  inFlight.set(key, attempt);
  return attempt;
}

async function attemptOf(key: string): Promise<Outcome> {
  const item = items.find((i) => i.key === key);
  const business = owner;
  if (!item || !business) return { type: "offline" };
  change(key, { sending: true, failure: undefined });
  const outcome = await post(business, item);
  // Another account came in meanwhile: it is not told about this client. Its owner gets the same quote on coming back.
  if (owner !== business) return { type: "offline" };
  if (outcome.type === "ready") {
    await discard(key);
    if (key !== foreground) onReady?.(outcome.quote);
  } else if (outcome.type === "rejected") {
    const { message, status } = outcome;
    change(key, { sending: false, failure: { message, fixable: [400, 413, 422].includes(status) } });
  } else {
    change(key, { sending: false });
    clearTimeout(retry);
    retry = setTimeout(() => void flush(), RETRY_MS);
  }
  return outcome;
}

/** Sends the waiting ones in order, until one finds no signal. */
export async function flush(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    const tried = new Set<string>();
    for (;;) {
      const next = items.find((i) => !i.sending && !i.failure && i.key !== foreground && !tried.has(i.key));
      if (!next) return;
      tried.add(next.key);
      if ((await deliver(next.key)).type === "offline") return;
    }
  } finally {
    flushing = false;
  }
}

async function post(business: string, { key, photos, audio, note }: Shipment): Promise<Outcome> {
  if (!navigator.onLine) return { type: "offline" };
  const form = new FormData();
  photos.forEach((photo) => form.append("photos", photo));
  if (audio) form.append("audio", audio, audio.type.includes("mp4") ? "nota.m4a" : "nota.webm");
  if (note) form.append("note", note);

  let res: Response;
  let text: string;
  try {
    res = await fetch("/api/quotes", {
      method: "POST",
      headers: { "Idempotency-Key": key, "Coti-Business": business },
      body: form,
    });
    text = await res.text();
  } catch {
    // No response, or it was cut halfway: the quote may exist, and the key keeps the resend from duplicating it.
    return { type: "offline" };
  }

  let data: { quote?: Quote; demo?: boolean; error?: string } = {};
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    // Something arrived that is not Coti's response (a 502 from the proxy, an HTML page): it is not the person's internet.
  }
  if (!res.ok || !data.quote) {
    const message = typeof data.error === "string" ? data.error.trim() : "";
    return { type: "rejected", status: res.status, message: message || "Coti no respondió bien. Inténtalo en un momento." };
  }
  track("quote_generated", {
    photos_count: photos.length,
    has_audio: Boolean(audio),
    has_text: Boolean(note),
    items_count: data.quote.items.length,
    demo: Boolean(data.demo),
  });
  return { type: "ready", quote: data.quote, demo: Boolean(data.demo) };
}
