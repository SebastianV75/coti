import { noteUnfinished, readFinished } from "@/components/new-quote/unfinished";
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
/**
 * Whether the saved draft on the phone has been read in this session.
 * While reading, waiting for the form, or after a failed read, nothing is written to or deleted from `draft/<business>/*`.
 */
let draftRead: "unasked" | "reading" | "ok" | "failed" | "waiting" = "unasked";
/** The draft read under way, shared by concurrent callers. */
let reading: Promise<Draft | null> | null = null;
/** What each field has on the phone. A field missing here has to be written, whatever it holds. */
let stored: Partial<Record<Field, unknown>> = EMPTY;
/**
 * The outbox key of exactly this input, which will be the id of its quote. It is saved with the draft: generating the
 * same thing again after a reload, or from another tab, gives the same quote. Any change of input gets another key.
 */
let identity: { key: string; photos: File[]; audio: Blob | null; note: string } | null = null;
/**
 * Which save each field on the phone comes from. The key is saved with the ones it belongs to: another tab may write
 * a field afterwards, and with that key its content would get the quote of a different one.
 */
let versions: Partial<Record<Field, string>> = {};
/** What decides the quote, and so what the key identifies. */
const INPUT = ["photos", "audio", "note"] as const;
/** The shipment that took the draft. Until something else is captured, what the phone has under `draft/` is its backup. */
let handedTo: string | null = null;

/** Changes when the captured work is let go: whatever was still being prepared for it must not be saved afterwards. */
let work = {};
export const currentWork = () => work;
export const dropUnfinished = () => void (work = {});

export function readCapture(business: string): Capture {
  if (owner !== business) {
    forgetCapture();
    owner = business;
  }
  return capture;
}

/** It was deleted from the phone: it must not come back from memory either. */
export function forgetCapture() {
  dropUnfinished();
  owner = null;
  capture = EMPTY;
  restored = false;
  draftRead = "unasked";
  reading = null;
  stored = EMPTY;
  versions = {};
  identity = null;
  handedTo = null;
}

/** Whether the screen has finished checking the phone's draft (`ok` only once `draftRestored()` ran). */
export const draftReadState = () => (restored ? "ok" : draftRead === "ok" ? "reading" : draftRead);

/** The screen could not apply the draft that was just read (left or another job is in the form): keep disk protected. */
export function keepDraftUnread() {
  if (!restored) draftRead = "waiting";
}

/** What is captured right now, for whoever is about to close the page. `unsaved`: the phone does not have all of it. */
export function liveDraft(): { draft: boolean; unsaved: boolean } {
  const draft = !isEmpty(capture);
  return { draft, unsaved: draft && !FIELDS.every(same) };
}

const fileTag = (file: File) => `${file.name}/${file.size}/${file.lastModified}`;
async function blobBytes(blob: Blob): Promise<Uint8Array> {
  const buf = await blob.arrayBuffer?.();
  if (buf) return new Uint8Array(buf);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

async function sameBlob(a: Blob, b: Blob): Promise<boolean> {
  if (a === b) return true;
  if (a.size !== b.size || a.type !== b.type) return false;
  const [x, y] = await Promise.all([blobBytes(a), blobBytes(b)]);
  return x.every((byte, i) => byte === y[i]);
}
async function sameDiskPhotos(files: File[], onDisk: unknown): Promise<boolean> {
  if (!Array.isArray(onDisk) || onDisk.length !== files.length) return false;
  for (let i = 0; i < files.length; i++) {
    const item = onDisk[i];
    if (!(item instanceof File) || fileTag(item) !== fileTag(files[i]) || !(await sameBlob(files[i], item))) return false;
  }
  return true;
}

async function missingOnDisk(saved: [string, unknown][], current: Capture): Promise<Field[]> {
  const disk = new Map(saved.map(([field, record]) => [field, (record as { value?: unknown } | undefined)?.value]));
  const missing: Field[] = [];
  if (current.note.trim() !== "" && disk.get("note") !== current.note) missing.push("note");
  const photos = filesOf(current.photos);
  if (photos.length > 0 && !(await sameDiskPhotos(photos, disk.get("photos")))) missing.push("photos");
  const audio = disk.get("audio");
  if (current.audio && (!(audio instanceof Blob) || !(await sameBlob(current.audio, audio)))) missing.push("audio");
  if (current.seconds > 0 && disk.get("seconds") !== current.seconds) missing.push("seconds");
  if (current.example && disk.get("example") !== current.example) missing.push("example");
  return missing;
}

/**
 * Checks whether what is captured in this tab is still on the phone: another tab may have deleted or replaced it.
 * Clears missing fields from `stored` so `liveDraft()` agrees and a later save writes them again.
 */
export async function checkLiveDraft(): Promise<{ draft: boolean; unsaved: boolean; unread: boolean }> {
  const live = liveDraft();
  if (!live.draft || live.unsaved || !owner) return { ...live, unread: false };
  const business = owner;
  const snapshot = capture;
  const saved = await readAll(`draft/${business}/`).catch(() => null);
  if (owner !== business || isEmpty(capture)) return { ...liveDraft(), unread: false };
  if (!saved) return { ...liveDraft(), unread: true };
  const missing = await missingOnDisk(saved, snapshot).catch(() => null);
  if (owner !== business || isEmpty(capture)) return { ...liveDraft(), unread: false };
  if (!missing) return { ...liveDraft(), unread: true };
  if (capture !== snapshot) return checkLiveDraft();
  if (missing.length === 0) return { draft: true, unsaved: false, unread: false };
  const kept = { ...stored };
  for (const field of missing) delete kept[field];
  stored = kept;
  return { draft: true, unsaved: true, unread: false };
}

const isEmpty = ({ photos, audio, note }: Pick<Capture, "photos" | "audio" | "note">) =>
  photos.length === 0 && audio === null && note.trim() === "";
const sameFiles = (a: File[], b: File[]) => a.length === b.length && a.every((file, i) => file === b[i]);
const filesOf = (photos: Photo[]) => photos.map((p) => p.file);
const same = (field: Field) => {
  if (!(field in stored)) return false;
  return field === "photos" ? sameFiles(filesOf(capture.photos), stored.photos as File[]) : capture[field] === stored[field];
};

/**
 * The note of the draft and what was written before it came back: neither replaces the other. If what is written
 * already starts with that note, spaces and line breaks aside, it is not repeated.
 */
export function joinNotes(saved: string, written: string): string {
  if (!written.trim()) return saved;
  const words = (text: string) => text.trim().replace(/\s+/g, " ");
  return words(written).startsWith(words(saved)) ? written : `${saved}\n${written}`;
}

/** Runs `then` when no word is half-written by a predictive keyboard (mark of app/layout.tsx). Returns how to cancel it. */
export function afterWord(then: () => void): () => void {
  const field = document.querySelector("[data-composing]");
  if (!field) {
    then();
    return () => {};
  }
  field.addEventListener("compositionend", then, { once: true });
  return () => field.removeEventListener("compositionend", then);
}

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
 * Saves only what changed: typing in the note does not write the photos again. False if the phone does not have all of
 * it; what was left unsaved is tried again on the next change.
 */
export async function saveCapture(changes: Partial<Capture>): Promise<boolean> {
  capture = { ...capture, ...changes };
  if (!owner) return true;
  if (draftRead !== "ok" && draftRead !== "unasked") return isEmpty(capture);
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
  const values: Partial<Draft> = {};
  for (const f of changed) Object.assign(values, { [f]: f === "photos" ? filesOf(capture.photos) : capture[f] });
  stored = { ...stored, ...values };

  const record = (value: unknown, id?: string) =>
    (Array.isArray(value) ? value.length > 0 : value) ? { savedAt, value, id } : undefined;
  versions = { ...versions };
  for (const f of changed) versions[f] = record(values[f]) && crypto.randomUUID();
  const saved = versions;
  const answered = noteUnfinished(owner, values);
  const key = isEmpty(capture) ? undefined : keyOf({ ...capture, photos: filesOf(capture.photos) });
  try {
    await write([...changed.map((f): [string, unknown] => [`draft/${owner}/${f}`, record(values[f], saved[f])]), [`draft/${owner}/key`, record(key && { key, of: saved })]]);
    // An earlier save may have failed while this one was waiting.
    return FIELDS.every(same);
  } catch {
    const missing = { ...stored };
    for (const f of changed) if (missing[f] === values[f]) delete missing[f];
    stored = missing;
    return false;
  } finally {
    answered();
  }
}

/**
 * The outbox takes the draft with this key. Returns what to delete from the phone in the same write that saves the
 * shipment: either both happen or neither does, so there is always a copy.
 */
export function handOff(key: string): string[] {
  if (draftRead !== "ok" && draftRead !== "unasked") return [];
  handedTo = key;
  return [...FIELDS, "key"].map((f) => `draft/${owner}/${f}`);
}

/** The draft left on the phone, the first time it is asked for after loading the page. Null if there is none. */
export function readDraft(): Promise<Draft | null> {
  if (restored || !owner) return Promise.resolve(null);
  if (reading) return reading;
  const business = owner;
  draftRead = "reading";
  const attempt = loadDraft(business).finally(() => {
    if (reading === attempt) reading = null;
  });
  return (reading = attempt);
}

async function loadDraft(business: string): Promise<Draft | null> {
  let saved: [string, unknown][];
  try {
    saved = await readFinished(business);
  } catch (err) {
    if (owner === business) draftRead = "failed";
    throw err;
  }
  if (owner !== business) return null;
  draftRead = "ok";
  const limit = Date.now() - DRAFT_DAYS * 24 * 3600 * 1000;
  const current: Record<string, unknown> = {};
  const ids: Record<string, string | undefined> = {};
  const expired: string[] = [];
  for (const [key, record] of saved) {
    const { savedAt, value, id } = record as { savedAt: number; value: unknown; id?: string };
    if (savedAt < limit) expired.push(`draft/${key}`);
    else if (key.startsWith(`${business}/`)) {
      const field = key.slice(business.length + 1);
      current[field] = value;
      ids[field] = id;
    }
  }
  if (expired.length) void write(expired.map((key) => [key, undefined])).catch(() => {});

  const { key: kept, ...fields } = current;
  const draft: Draft = { photos: [], audio: null, seconds: 0, note: "", example: false, ...fields };
  if (isEmpty({ ...draft, photos: draft.photos.map((file) => ({ file, url: "" })) })) {
    restored = true;
    if (!isEmpty(capture)) void saveCapture({});
    return null;
  }
  const { key, of } = (kept ?? {}) as { key?: string; of?: typeof versions };
  if (key && of && !identity && INPUT.every((f) => of[f] === ids[f])) {
    identity = { key, photos: draft.photos, audio: draft.audio, note: draft.note.trim() };
  }
  return draft;
}

/** The screen already used (or ruled out) the draft of the phone. */
export const draftRestored = () => {
  restored = true;
  draftRead = "ok";
};
