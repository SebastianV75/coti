import { readAll, write } from "@/lib/client/local-db";
import { forgetBackup } from "@/lib/client/outbox";

/** A photo ready to send, with its preview. */
export type Photo = { file: File; url: string };

type Capture = { photos: Photo[]; audio: Blob | null; audioUrl: string | null; seconds: number; note: string; example: boolean };

/** What is kept on the phone: without the preview URLs, which die with the page. */
export type Draft = { photos: File[]; audio: Blob | null; seconds: number; note: string; example: boolean };

export const EMPTY: Capture = { photos: [], audio: null, audioUrl: null, seconds: 0, note: "", example: false };

/** A draft nobody came back for is deleted: it holds photos and voices of clients. */
const DRAFT_DAYS = 30;
const FIELDS = ["photos", "audio", "seconds", "note", "example"] as const;
type Field = (typeof FIELDS)[number];

/**
 * What was captured and not yet generated. It lives outside the components so it is still there if the person goes to
 * check a price and comes back, and it is copied to the phone so it survives a reload or closing the app.
 * Each business has its own: another account on the same phone does not see it.
 */
let capture = EMPTY;
let owner: string | null = null;
/** Already looked for on the phone: from there on, what is in memory is the latest. */
let restored = false;
/** What each field has on the phone. A field missing here has to be written, whatever it holds. */
let stored: Partial<Record<Field, unknown>> = EMPTY;
/**
 * The outbox key of exactly this input, which will be the id of its quote. It is saved with the draft: generating the
 * same thing again after a reload, or from another tab, gives the same quote. Any change of input gets another key.
 */
let identity: { key: string; photos: File[]; audio: Blob | null; note: string } | null = null;
/** The shipment that took the draft. Until something else is captured, what the phone has under `draft/` is its backup. */
let handedTo: string | null = null;

export function readCapture(business: string): Capture {
  if (owner !== business) {
    owner = business;
    capture = EMPTY;
    restored = false;
    stored = EMPTY;
    identity = null;
    handedTo = null;
  }
  return capture;
}

const isEmpty = ({ photos, audio, note }: Pick<Capture, "photos" | "audio" | "note">) =>
  photos.length === 0 && audio === null && note.trim() === "";
const sameFiles = (a: File[], b: File[]) => a.length === b.length && a.every((file, i) => file === b[i]);
const filesOf = (photos: Photo[]) => photos.map((p) => p.file);
const same = (field: Field) => {
  if (!(field in stored)) return false;
  return field === "photos" ? sameFiles(filesOf(capture.photos), stored.photos as File[]) : capture[field] === stored[field];
};

/** The key to send this input with. */
export function keyOf({ photos, audio, note }: Pick<Draft, "photos" | "audio" | "note">): string {
  const text = note.trim();
  if (!identity || !sameFiles(identity.photos, photos) || identity.audio !== audio || identity.note !== text) {
    identity = { key: crypto.randomUUID(), photos, audio, note: text };
  }
  return identity.key;
}

/** That input is on its way or already is a quote: capturing the same thing again is another job. */
export function retireKey(key: string) {
  if (identity?.key === key) identity = null;
}

/**
 * Saves only what changed: typing in the note does not write the photos again. False if the phone did not allow it;
 * what was left unsaved is tried again on the next change.
 */
export async function saveCapture(changes: Partial<Capture>): Promise<boolean> {
  capture = { ...capture, ...changes };
  if (!owner) return true;
  if (handedTo) {
    // The outbox already moved the draft; if it could not, the draft is the only copy that survives closing the app.
    if (isEmpty(capture)) return true;
    forgetBackup(handedTo);
    handedTo = null;
    stored = {};
  }
  const changed = FIELDS.filter((f) => !same(f));
  if (changed.length === 0) return true;
  const savedAt = Date.now();
  const values: Partial<Record<Field, unknown>> = {};
  for (const f of changed) values[f] = f === "photos" ? filesOf(capture.photos) : capture[f];
  stored = { ...stored, ...values };

  const record = (value: unknown) => ((Array.isArray(value) ? value.length > 0 : value) ? { savedAt, value } : undefined);
  const key = isEmpty(capture) ? undefined : keyOf({ ...capture, photos: filesOf(capture.photos) });
  try {
    await write([...changed.map((f): [string, unknown] => [`draft/${owner}/${f}`, record(values[f])]), [`draft/${owner}/key`, record(key)]]);
    return true;
  } catch {
    const missing = { ...stored };
    for (const f of changed) if (missing[f] === values[f]) delete missing[f];
    stored = missing;
    return false;
  }
}

/**
 * The outbox takes the draft with this key. Returns what to delete from the phone in the same write that saves the
 * shipment: either both happen or neither does, so there is always a copy.
 */
export function handOff(key: string): string[] {
  handedTo = key;
  return [...FIELDS, "key"].map((f) => `draft/${owner}/${f}`);
}

/** The draft left on the phone, the first time it is asked for after loading the page. Null if there is none. */
export async function readDraft(): Promise<Draft | null> {
  if (restored || !owner) return null;
  const business = owner;
  const saved = await readAll("draft/").catch(() => []);
  const limit = Date.now() - DRAFT_DAYS * 24 * 3600 * 1000;
  const current: Record<string, unknown> = {};
  const expired: string[] = [];
  for (const [key, record] of saved) {
    const { savedAt, value } = record as { savedAt: number; value: unknown };
    if (savedAt < limit) expired.push(`draft/${key}`);
    else if (key.startsWith(`${business}/`)) current[key.slice(business.length + 1)] = value;
  }
  if (expired.length) void write(expired.map((key) => [key, undefined])).catch(() => {});

  const { key, ...fields } = current;
  const draft: Draft = { photos: [], audio: null, seconds: 0, note: "", example: false, ...fields };
  if (isEmpty({ ...draft, photos: draft.photos.map((file) => ({ file, url: "" })) })) return null;
  if (typeof key === "string" && !identity) {
    identity = { key, photos: draft.photos, audio: draft.audio, note: draft.note.trim() };
  }
  return draft;
}

/** The screen already used (or ruled out) the draft of the phone. */
export const draftRestored = () => {
  restored = true;
};
