import { track } from "@/lib/client/analytics";
import { forgetUnfinished, handOver } from "@/components/new-quote/unfinished";
import { change as changeSaved, erase, readAll, whenErased, write } from "@/lib/client/local-db";
import { PROGRESS_TYPE } from "@/lib/progress-stream";
import type { AgentProgress, Quote } from "@/lib/types";

/**
 * Quotes on their way to the server. Each one is saved on the phone before it is sent and deleted when its quote
 * arrives, so closing the app or losing signal halfway loses nothing. It is resent when signal returns, when coming
 * back to the app and every RETRY_MS. The `key` travels on every attempt and the server builds a single quote per key.
 * What the server answered that it cannot do is remembered too: each attempt may spend one of the business's AI uses, so
 * opening the app again does not resend it.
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
  /** The key to go without the voice note, when another tab may have the same draft from before it was recorded. */
  voiceless?: string;
  /** The person chose to go on without the voice note after it could not be heard: it stays here but is not sent. */
  withoutVoice?: boolean;
};

export type Pending = Shipment & {
  sending: boolean;
  /**
   * The server answered that it cannot. `fixable`: changing what was captured may help. `retryAt`: it is something that
   * passes (Coti is full, a Wi-Fi sign-in page answered instead), so it is resent on its own from then on.
   * `voice`: what failed was hearing the voice note.
   */
  failure?: { message: string; fixable: boolean; voice?: boolean; retryAt?: number };
  /** This phone did not let it be saved: it is lost if the app is closed. */
  unsaved?: boolean;
};

export type Outcome =
  | { type: "ready"; quote: Quote; demo: boolean }
  | { type: "rejected"; message: string; status: number; passing: boolean; voice?: boolean }
  | { type: "offline" };

/** Each one can weigh a few MB. */
export const MAX_PENDING = 10;
/** The phone may believe it has signal when it does not, and then nobody announces that it returned. */
export const RETRY_MS = 30_000;
/** After an answer that passes on its own there is no hurry: resending right away would only add to the queue. */
export const RETRY_LATER_MS = 2 * 60_000;

/** Uploading several photos with a weak signal and waiting for a turn can take minutes; past this, nobody is answering. */
export const ANSWER_MS = 5 * 60_000;
/** Once it answers, the server gives a sign every few seconds (`PULSE_MS`): this long without one is a dead connection. */
export const SILENCE_MS = 45_000;
/** Whoever signs out waits this long for the phone to read what is saved. Safari sometimes never answers. */
export const READ_MS = 3000;

const NONE: Pending[] = [];
let owner: string | null = null;
let items: Pending[] = NONE;
/** The one the new quote screen is showing: that screen tells its result. */
let foreground: string | null = null;
/** That screen, while it follows the work. */
let onProgress: ((progress: AgentProgress) => void) | null = null;
let visible: Pending[] = NONE;
let unsaved: Pending[] = NONE;
let onReady: ((quote: Quote) => void) | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let flushing = false;
/** The deletion of what this account has on the phone, while it lasts. */
let erasing: Promise<void> | null = null;
const inFlight = new Map<string, Promise<Outcome>>();
/** Given everything saved on the phone, the keys of the draft a shipment came from. */
export type DraftKeys = (saved: [key: string, value: unknown][]) => string[];
/** Shipments the phone could not save, with the draft they came from, still on the phone: it is their copy. */
const backups = new Map<string, DraftKeys>();
/** How to forget what was noted of the draft of each shipment (see `handOver`): until it is saved, it is its copy. */
const noted = new Map<string, () => void>();
function forgetNoted(key: string) {
  noted.get(key)?.();
  noted.delete(key);
}
/** The key a shipment had when it was going to be sent with its voice note. */
const keyBefore = new Map<string, string>();
const listeners = new Set<() => void>();
/** The phone has not given back what this business left saved. */
let unread = false;
/** The read of it that is under way. */
let reading: Promise<boolean> | null = null;
/** The ones that left the outbox: a read that started before must not bring them back. */
const gone = new Set<string>();

/** Tells the other tabs of this browser which business deleted its work. Without it they find out when they save. */
let tabs: BroadcastChannel | null = null;

const isFixable = (status: number) => [400, 413, 422].includes(status);
/** No session, or another account is open: it is solved by signing in, and the app opens again with the right one. */
const isAboutAccount = (status: number) => [401, 409].includes(status);

function update(next: Pending[]) {
  items = next;
  visible = items.filter((i) => i.key !== foreground);
  const only = items.filter((i) => i.unsaved);
  unsaved = only.length > 0 ? only : NONE;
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
/** The ones the phone did not let be saved, also the one the new quote screen is showing. */
export const getUnsaved = () => unsaved;

const recordKey = (business: string, key: string) => `outbox/${business}/${key}`;
/**
 * Why the last attempt failed. Apart from the shipment: its photos are not written again, and a failure that arrives
 * after another tab sent or deleted the shipment does not bring it back.
 */
const failureKey = (business: string, key: string) => `outbox-failure/${business}/${key}`;
const saveFailure = (business: string, key: string, failure: Pending["failure"]) =>
  write([[failureKey(business, key), failure]]).catch(() => {});

/** Sends the waiting ones and wakes up for those whose time has not come yet. */
const sendWaiting = () => flush().finally(schedule);

const onReturn = () => {
  if (document.visibilityState !== "visible") return;
  if (unread) void readAgain();
  else void flush();
};

/** A phone that failed to read once may answer now: what appears is sent. False if it still cannot be read. */
async function readAgain(): Promise<boolean> {
  const read = await readSaved();
  void sendWaiting();
  return read;
}

/** Loads what was left waiting by this business and starts sending it. `ready` tells about the quotes nobody is looking at. */
export async function openOutbox(business: string, ready: (quote: Quote) => void): Promise<void> {
  onReady = ready;
  if (owner === business) return;
  owner = business;
  update(NONE);
  window.addEventListener("online", onReturn);
  document.addEventListener("visibilitychange", onReturn);
  // What was deleted is still on this page: it starts over.
  whenErased(() => window.location.reload());
  if (typeof BroadcastChannel !== "undefined") {
    tabs ??= new BroadcastChannel("coti-local-work");
    tabs.onmessage = ({ data }: MessageEvent<string>) => {
      if (data === owner) window.location.reload();
    };
  }
  unread = true;
  reading = null;
  await readSaved();
  await sendWaiting();
}

/**
 * Loads what was left saved, if it has not been possible yet: the phone does not always answer the first time. False
 * if it still cannot be read.
 */
function readSaved(): Promise<boolean> {
  const business = owner;
  if (!business || !unread) return Promise.resolve(true);
  if (reading) return reading;
  const attempt: Promise<boolean> = load(business).finally(() => {
    if (reading === attempt) reading = null;
  });
  return (reading = attempt);
}

async function load(business: string): Promise<boolean> {
  const [saved, failed] = await Promise.all([
    readAll(recordKey(business, "")).catch(() => null),
    readAll(failureKey(business, "")).catch(() => null),
  ]);
  // Without the quotes or their failures, loading them would resend a refusal as if it had never happened.
  if (!saved || !failed) return false;
  // Signing out meanwhile: what got deleted is not brought back.
  await erasing?.catch(() => {});
  if (owner !== business || !unread) return true;
  unread = false;
  const failures = new Map(failed as [string, Pending["failure"]][]);
  const latest = Date.now() + RETRY_LATER_MS;
  for (const [key, failure] of failures) {
    // Another tab sent or deleted the shipment: its key, which is also the client's link, does not stay here.
    if (!saved.some(([k]) => k === key)) void saveFailure(business, key, undefined);
    // If the clock of the phone was set back meanwhile, the wait is still at most the usual one.
    else if (failure?.retryAt && failure.retryAt > latest) {
      failure.retryAt = latest;
      void saveFailure(business, key, failure);
    }
  }
  const loaded = saved
    .map(([, value]): Pending => {
      const shipment = value as Shipment;
      return { ...shipment, sending: false, failure: failures.get(shipment.key) };
    })
    .filter((s) => !gone.has(s.key) && !items.some((i) => i.key === s.key));
  update([...loaded, ...items].sort((a, b) => a.createdAt - b.createdAt));
  return true;
}

/** Something else is going to be saved over that draft: deleting the shipment must not delete the new one. */
export const forgetBackup = (key: string) => void backups.delete(key);
/** The draft it comes from is still on the phone: the shipment is not saved. */
export const hasBackup = (key: string) => backups.has(key);

/**
 * Sends what the new quote screen just captured. Without signal it stays waiting. `draftKeys`: the draft it comes from,
 * which leaves the phone only if the shipment gets saved. `follow` hears what the server is doing until `release`.
 */
export function send(
  business: string,
  shipment: Shipment,
  draftKeys?: DraftKeys,
  follow: ((progress: AgentProgress) => void) | null = null
): Promise<Outcome> {
  owner ??= business;
  foreground = shipment.key;
  onProgress = follow;
  update([...items.filter((i) => i.key !== shipment.key), { ...shipment, sending: true }]);
  if (draftKeys) backups.set(shipment.key, draftKeys);
  else forgetBackup(shipment.key);
  // A refused one that is generated again keeps its key.
  gone.delete(shipment.key);
  noted.set(shipment.key, handOver(business));
  const record = recordKey(business, shipment.key);
  changeSaved("", (saved) => {
    // Another tab may be sending the same thing without its voice note: it stays with it until there is a quote.
    const same = saved.find(([k]) => k === record)?.[1] as Shipment | undefined;
    const voice = same?.audio && !shipment.audio ? { audio: same.audio, seconds: same.seconds, withoutVoice: true } : {};
    return [[record, { ...shipment, ...voice }], ...(draftKeys?.(saved) ?? []).map((k): [string, undefined] => [k, undefined])];
  }).then(
    () => {
      forgetBackup(shipment.key);
      forgetNoted(shipment.key);
    },
    () => change(shipment.key, { unsaved: true })
  );
  return deliver(shipment.key);
}

/** The new quote screen stopped showing its shipment: from here on it is like the others. */
export function release() {
  foreground = null;
  onProgress = null;
  update(items);
}

/**
 * Deletes it from the phone first and only then from the screen: if the delete were still pending when the page
 * closes or reloads, the quote would come back.
 */
export async function discard(key: string): Promise<void> {
  const copy = forget(key);
  await changeSaved("", (saved) => copy(saved).map((k) => [k, undefined])).catch(() => {});
  update(items.filter((i) => i.key !== key));
}

/**
 * It goes back to the form. It leaves the screen now, and the phone when what is returned is deleted: whoever saves it
 * as a draft does both in one write, so that there is always a copy.
 */
export function takeBack(key: string): DraftKeys {
  const [business, item] = [owner, items.find((i) => i.key === key)];
  const copy = forget(key);
  update(items.filter((i) => i.key !== key));
  return (saved) => {
    const record = business && recordKey(business, key);
    const recorded = saved.find(([k]) => k === record)?.[1] as Shipment | undefined;
    // The voice note of another tab (see `send`) is not going back to this form: the phone keeps it, with its refusal.
    if (!business || !recorded?.audio || item?.audio) return copy(saved);
    return copy(saved).filter((k) => k !== record && k !== failureKey(business, key));
  };
}

/** It is not a shipment any more. Returns what the phone has of it. */
function forget(key: string): DraftKeys {
  const before = keyBefore.get(key);
  const both = before ? [key, before] : [key];
  const business = owner;
  const keys = business ? both.flatMap((k) => [recordKey(business, k), failureKey(business, k)]) : [];
  const drafts = both.map((k) => backups.get(k));
  for (const k of both) {
    backups.delete(k);
    gone.add(k);
    forgetNoted(k);
  }
  return (saved) => [...keys, ...drafts.flatMap((backup) => backup?.(saved) ?? [])];
}

/** One attempt without the voice note, because the person said so. It is saved first: a resend after a reload does the same. */
export async function deliverWithoutVoice(before: string): Promise<Outcome> {
  const item = items.find((i) => i.key === before);
  if (!item || !owner) return { type: "offline" };
  const business = owner;
  const key = item.voiceless ?? before;
  if (key !== before) {
    keyBefore.set(key, before);
    gone.add(before);
    gone.delete(key);
  }
  update(items.filter((i) => i === item || i.key !== key).map((i) => (i === item ? { ...i, key, withoutVoice: true, sending: true } : i)));
  const { createdAt, photos, audio, seconds, note, example } = item;
  const shipment: Shipment = { key, createdAt, photos, audio, seconds, note, example, withoutVoice: true };
  const old = key === before ? [] : [recordKey(business, before), failureKey(business, before)];
  // If the phone does not save it, it is still sent, and the notice says not to close Coti.
  const unsaved = await write([[recordKey(business, key), shipment], ...old.map((k): [string, undefined] => [k, undefined])]).then(() => false, () => true);
  if (!unsaved) forgetNoted(before);
  change(key, { unsaved });
  return deliver(key);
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
  // If this answer is lost the quote may exist: the earlier failure must not keep it from being resent.
  void saveFailure(business, key, undefined);
  const outcome = await post(business, item);
  // Signing out: what is being deleted must not get its failure back. If the phone could not delete it, it goes on as usual.
  await erasing?.catch(() => {});
  // Another account came in meanwhile: it is not told about this client. Its owner gets the same quote on coming back.
  if (owner !== business) return { type: "offline" };
  if (outcome.type === "ready") {
    await discard(key);
    if (key !== foreground) onReady?.(outcome.quote);
  } else if (outcome.type === "rejected") {
    const { message, passing, voice } = outcome;
    // Without the voice note, writing it is a way out.
    const failure: Pending["failure"] = { message, fixable: isFixable(outcome.status) || Boolean(voice), voice };
    if (passing) failure.retryAt = Date.now() + RETRY_LATER_MS;
    // The screen does not wait for a slow phone to save it. What was deleted meanwhile leaves nothing behind.
    if (!isAboutAccount(outcome.status) && items.some((i) => i.key === key)) void saveFailure(business, key, failure);
    change(key, { sending: false, failure });
    schedule();
  } else {
    change(key, { sending: false });
    // It may wait for days: the browser is asked not to delete it to make room.
    void navigator.storage?.persist?.().catch(() => {});
    schedule();
  }
  return outcome;
}

/** Wakes up when the next waiting one is due. */
function schedule() {
  clearTimeout(retry);
  const waits = items
    .filter((i) => !i.sending && (!i.failure || i.failure.retryAt))
    .map((i) => (i.failure?.retryAt ? Math.max(i.failure.retryAt - Date.now(), RETRY_MS) : RETRY_MS));
  if (waits.length) retry = setTimeout(() => void flush().finally(schedule), Math.min(...waits));
}
const isDue = ({ failure }: Pending) => !failure || (failure.retryAt !== undefined && failure.retryAt <= Date.now());

/** Sends the waiting ones in order, until one finds no signal. */
export async function flush(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    const tried = new Set<string>();
    for (;;) {
      const next = items.find((i) => !i.sending && isDue(i) && i.key !== foreground && !tried.has(i.key));
      if (!next) return;
      tried.add(next.key);
      if ((await deliver(next.key)).type === "offline") return;
    }
  } finally {
    flushing = false;
  }
}

type Answer = { quote?: Quote; demo?: boolean; error?: string; status?: number; voice?: boolean };

/** The body as it arrives. Each piece shows the connection is alive, however slow it is. */
async function* pieces(body: ReadableStream<Uint8Array>, signal: AbortSignal, alive: () => void) {
  const reader = body.getReader();
  signal.addEventListener("abort", () => void reader.cancel().catch(() => {}));
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    signal.throwIfAborted();
    alive();
    yield decoder.decode(value, { stream: !done });
    if (done) return;
  }
}

/** Reads the answer line by line, telling about the progress, and returns the last line: the result. */
async function follow(body: AsyncIterable<string>, tell: (progress: AgentProgress) => void): Promise<string> {
  let rest = "";
  let last = "";
  for await (const piece of body) {
    const lines = (rest + piece).split("\n");
    rest = lines.pop()!;
    for (const line of lines) {
      const { progress } = JSON.parse(line) as { progress?: AgentProgress };
      if (progress) tell(progress);
      else last = line;
    }
  }
  if (!last) throw new Error("The answer was cut before the result");
  return last;
}

async function whole(body: AsyncIterable<string>): Promise<string> {
  let text = "";
  for await (const piece of body) text += piece;
  return text;
}

async function post(business: string, { key, photos, audio: recorded, note, withoutVoice }: Shipment): Promise<Outcome> {
  if (!navigator.onLine) return { type: "offline" };
  const audio = withoutVoice ? null : recorded;
  const form = new FormData();
  photos.forEach((photo) => form.append("photos", photo));
  if (audio) form.append("audio", audio, audio.type.includes("mp4") ? "nota.m4a" : "nota.webm");
  if (note) form.append("note", note);

  // A network that drops without closing the connection never fails: without a limit the shipment would hang and,
  // with it, the ones behind.
  const cut = new AbortController();
  let limit: ReturnType<typeof setTimeout> | undefined;
  const waitAtMost = (ms: number) => {
    clearTimeout(limit);
    limit = setTimeout(() => cut.abort(), ms);
  };

  let res: Response;
  let text: string;
  try {
    waitAtMost(ANSWER_MS);
    res = await fetch("/api/quotes", {
      method: "POST",
      headers: { Accept: `${PROGRESS_TYPE}, application/json`, "Idempotency-Key": key, "Coti-Business": business },
      body: form,
      signal: cut.signal,
    });
    waitAtMost(SILENCE_MS);
    const body = res.body ? pieces(res.body, cut.signal, () => waitAtMost(SILENCE_MS)) : null;
    const streamed = res.headers.get("content-type")?.startsWith(PROGRESS_TYPE);
    if (!body) text = "";
    else text = streamed ? await follow(body, (p) => key === foreground && onProgress?.(p)) : await whole(body);
  } catch {
    // No response, or it was cut halfway: the quote may exist, and the key keeps the resend from duplicating it.
    return { type: "offline" };
  } finally {
    clearTimeout(limit);
  }

  let fromCoti = true;
  let data: Answer = {};
  try {
    data = JSON.parse(text) as Answer;
  } catch {
    fromCoti = false;
    // Something arrived that is not Coti's response (a 502 from the proxy, an HTML page): it is not the person's internet.
  }
  // Once it is telling its progress the answer is already a 200: what fails afterwards comes inside.
  const status = data.status ?? res.status;
  if (!res.ok || !data.quote) {
    const message = typeof data.error === "string" ? data.error.trim() : "";
    return {
      type: "rejected",
      status,
      message: message || "Coti no respondió bien. Inténtalo en un momento.",
      passing: !isFixable(status) && (!fromCoti || status === 429 || status === 503),
      voice: data.voice || undefined,
    };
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

/**
 * What the open account has on this phone and has not become a quote. `unread`: the phone did not let all of it be
 * read, so there may be more than what is counted.
 */
export async function localWork(): Promise<{ pending: number; unsaved: number; draft: boolean; unread: boolean }> {
  const tooLong = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), READ_MS));
  const read = !unread || (await Promise.race([readAgain(), tooLong]));
  const draft = owner ? await readAll(`draft/${owner}/`).catch(() => null) : [];
  return {
    pending: items.length,
    unsaved: items.filter((i) => i.unsaved).length,
    draft: Boolean(draft?.some(([key]) => ["photos", "audio", "note"].includes(key.split("/").at(-1)!))),
    unread: !read || !draft,
  };
}

/** Deletes it: for whoever signs out on a phone that is not theirs. */
export async function eraseLocalWork(): Promise<void> {
  const business = owner;
  if (!business) return;
  const mine = erase([`draft/${business}/`, recordKey(business, ""), failureKey(business, "")]).then(() => {
    unread = false;
    forgetUnfinished(business);
    update(NONE);
  });
  erasing = mine;
  await mine.finally(() => {
    if (erasing === mine) erasing = null;
  });
  tabs?.postMessage(business);
}
