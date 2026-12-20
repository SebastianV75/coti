import { readAll, write } from "@/lib/client/local-db";

/** A photo ready to send, with its preview. */
export type Photo = { file: File; url: string };

type Capture = { photos: Photo[]; audio: Blob | null; audioUrl: string | null; seconds: number; note: string; example: boolean };

/** What is kept on the phone: without the preview URLs, which die with the page. */
export type Draft = { photos: File[]; audio: Blob | null; seconds: number; note: string; example: boolean };

export const EMPTY: Capture = { photos: [], audio: null, audioUrl: null, seconds: 0, note: "", example: false };

/** A draft nobody came back for is deleted: it holds photos and voices of clients. */
const DRAFT_DAYS = 30;
const FIELDS = ["photos", "audio", "seconds", "note", "example"] as const;

/**
 * What was captured and not yet generated. It lives outside the components so it is still there if the person goes to
 * check a price and comes back, and it is copied to the phone so it survives a reload or closing the app.
 * Each business has its own: another account on the same phone does not see it.
 */
let capture = EMPTY;
let owner: string | null = null;
/** Already looked for on the phone: from there on, what is in memory is the latest. */
let restored = false;

export function readCapture(business: string): Capture {
  if (owner !== business) {
    owner = business;
    capture = EMPTY;
    restored = false;
  }
  return capture;
}

/** Saves only what changed: typing in the note does not write the photos again. False if the phone did not allow it. */
export async function saveCapture(changes: Partial<Capture>): Promise<boolean> {
  const before = capture;
  capture = { ...capture, ...changes };
  const changed = FIELDS.filter((f) => capture[f] !== before[f]);
  if (!owner || changed.length === 0) return true;
  const savedAt = Date.now();
  const stored = (f: (typeof FIELDS)[number]) => {
    const value = f === "photos" ? capture.photos.map((p) => p.file) : capture[f];
    return (Array.isArray(value) ? value.length > 0 : value) ? { savedAt, value } : undefined;
  };
  return write(changed.map((f) => [`draft/${owner}/${f}`, stored(f)])).then(
    () => true,
    () => false
  );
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

  const draft: Draft = { photos: [], audio: null, seconds: 0, note: "", example: false, ...current };
  const something = draft.photos.length > 0 || draft.audio !== null || draft.note.trim() !== "";
  return something ? draft : null;
}

/** The screen already used (or ruled out) the draft of the phone. */
export const draftRestored = () => {
  restored = true;
};
