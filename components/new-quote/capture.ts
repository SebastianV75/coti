import { hasUnseen, idOf, inSlot, savedAtOf, slotsOf, type DraftRecord, type Slot } from "@/components/new-quote/draft-slots";
import { addLeftOut, NONE_LEFT_OUT, photoNotice, type LeftOut } from "@/components/new-quote/photo-notice";
import { noteUnfinished, readFinished } from "@/components/new-quote/unfinished";
import { change, readAll, write } from "@/lib/client/local-db";
import { forgetBackup, getUnsaved, giveBack, hasBackup, type DraftKeys, type Shipment } from "@/lib/client/outbox";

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
 * Going on without the voice does not change the input: a recording has one key in every tab, with its voice or not.
 */
type Identity = { key: string; photos: File[]; audio: Blob | null; note: string };
/**
 * The ones this work has had, the last first. Going back to an earlier input goes back to its key: another tab may
 * have opened the draft when it was like that.
 */
let identities: Identity[] = [];
const MAX_IDENTITIES = 50;
/**
 * Which save each field on the phone comes from. The key is saved with the ones it belongs to: another tab may write
 * a field afterwards, and with that key its content would get the quote of a different one.
 */
let versions: Partial<Record<Field, string>> = {};
/** Those of each save under way. */
const saving = new Set<typeof versions>();
/** What decides the quote, and so what the key identifies. */
const INPUT = ["photos", "audio", "note"] as const;
/**
 * Where this tab keeps its draft. `known`: the saves it has seen there. If something else appears, another tab is using
 * that slot, and this one moves to its own. `loaded`: what it had when this tab opened it, with the save of each field.
 */
type Place = { slot: string; known: Set<string>; loaded?: { draft: Draft; ids: Partial<Record<Field, string>> } };
let place: Place = { slot: "", known: new Set() };

/** Another draft of this business on the phone: the one of another tab, or one left there. */
export type OtherDraft = Draft & { slot: string; savedAt: number; ids: string[] };
const NO_OTHERS: OtherDraft[] = [];
let others = NO_OTHERS;
const watchers = new Set<() => void>();
export const getOtherDrafts = () => others;
export const getNoOtherDrafts = () => NO_OTHERS;
export const subscribeOtherDrafts = (notify: () => void) => {
  watchers.add(notify);
  return () => void watchers.delete(notify);
};
function setOthers(next: OtherDraft[]) {
  if (next.length === 0 && others.length === 0) return;
  others = next;
  watchers.forEach((notify) => notify());
}

/** The capture screen was left: nothing is waiting for the form to be free any more. */
let left = false;
/** What is captured is only in this page: closing it loses it. Also told on the other screens. */
let onlyHere = false;
export const isDraftUnsaved = () => onlyHere;
export const subscribeDraftUnsaved = (notify: () => void) => {
  watchers.add(notify);
  return () => void watchers.delete(notify);
};
function setOnlyHere(next: boolean) {
  if (next === onlyHere) return;
  onlyHere = next;
  watchers.forEach((notify) => notify());
}

/**
 * While the draft of the phone is read, nothing captured is saved. A phone that works answers well before this, and
 * then nothing is said; from here on, what is captured is told as unsaved until the phone answers.
 */
export const SLOW_READ_MS = 1000;
let slowRead = false;
/** Once told, it stays until the phone confirms the save or nothing is captured: `stored` is filled in before it answers. */
function tellIfOnlyHere() {
  const { draft, unsaved } = liveDraft();
  if (!draft || (!unsaved && saving.size === 0)) setOnlyHere(false);
  else if (unsaved && (draftRead !== "reading" || slowRead)) setOnlyHere(true);
}

/** The photos that were not added because their screen was left before they were ready. Nobody has been told yet. */
let photosLeftOut = NONE_LEFT_OUT;
export const getPhotosLeftOut = () => photosLeftOut;
export const getPhotosLeftOutNotice = () => photoNotice(photosLeftOut.rejected, photosLeftOut.extras);
function setPhotosLeftOut(next: LeftOut) {
  photosLeftOut = next;
  watchers.forEach((notify) => notify());
}
export const leaveOutPhotos = (more: LeftOut) => setPhotosLeftOut(addLeftOut(photosLeftOut, more));
export const photosLeftOutTold = () => setPhotosLeftOut(NONE_LEFT_OUT);

/** The shipment that took the draft. Until something else is captured, what the phone has under `draft/` is its backup. */
let handedTo: { id: string; input: Input } | null = null;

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
  identities = [];
  handedTo = null;
  place = { slot: "", known: new Set() };
  setOthers(NO_OTHERS);
  setOnlyHere(false);
  setPhotosLeftOut(NONE_LEFT_OUT);
}

/** Whether the screen has finished checking the phone's draft (`ok` only once `draftRestored()` ran). */
export const draftReadState = () => (restored ? "ok" : draftRead === "ok" ? "reading" : draftRead);

/** The screen could not apply the draft that was just read (left or another job is in the form): keep disk protected. */
export function keepDraftUnread() {
  if (!restored) draftRead = "waiting";
}

/** The capture screen opens or is left. What it could not save without mixing it with the unread draft goes apart. */
export function captureScreen(open: boolean) {
  left = !open;
  if (left) void saveCapture({});
}

/** From here on what is captured has its own slot, without waiting for the draft on the phone, which stays where it is. */
function keepApart() {
  place = { slot: crypto.randomUUID(), known: new Set() };
  stored = {};
  versions = {};
  draftRestored();
  void findOtherDrafts();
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

async function missingOnDisk(saved: Slot | undefined, current: Capture): Promise<Field[]> {
  const disk = new Map([...(saved ?? [])].map(([field, record]) => [field, record.value]));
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
  const missing = await missingOnDisk(slotsOf(saved).get(place.slot), snapshot).catch(() => null);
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

type Input = Pick<Draft, "photos" | "audio" | "note">;

const sameInput = (a: Input, b: Input) => sameFiles(a.photos, b.photos) && a.audio === b.audio && a.note.trim() === b.note.trim();

/** The key to send this input with. */
export function keyOf({ photos, audio, note }: Input): string {
  const text = note.trim();
  const found =
    identities.find((i) => sameFiles(i.photos, photos) && i.audio === audio && i.note === text) ?? { key: crypto.randomUUID(), photos, audio, note: text };
  identities = [found, ...identities.filter((i) => i !== found)].slice(0, MAX_IDENTITIES);
  return found.key;
}

/** That quote comes back to the form with its key: another tab may still send it, and it has to be the same one. */
export function keepKey({ key, photos, audio, note }: Input & { key: string }) {
  identities = [{ key, photos, audio, note: note.trim() }, ...identities];
}

/** That input is on its way or already is a quote: capturing the same thing again is another job. */
export function retireKey(key: string) {
  const sent = identities.findIndex((i) => i.key === key);
  // What came after it is already the next job.
  if (sent >= 0) identities = identities.slice(0, sent);
}

/**
 * Saves only what changed: typing in the note does not write the photos again. False if the phone does not have all of
 * it; what was left unsaved is tried again on the next change.
 */
export async function saveCapture(changes: Partial<Capture>): Promise<boolean> {
  const saved = await save(changes);
  tellIfOnlyHere();
  return saved;
}

async function save(changes: Partial<Capture>): Promise<boolean> {
  capture = { ...capture, ...changes };
  if (!owner) return true;
  if (draftRead !== "ok" && draftRead !== "unasked") {
    if (!left || draftRead === "reading" || isEmpty(capture)) return isEmpty(capture);
    // The phone has just failed to answer: this save may not be answered either.
    if (draftRead === "failed") setOnlyHere(true);
    keepApart();
  }
  if (handedTo) {
    // The outbox already moved the draft; if it could not, the draft is the only copy that survives closing the app.
    if (isEmpty(capture)) return true;
    const { id, input } = handedTo;
    if (sameInput(input, draftOf(capture))) forgetBackup(id);
    else if (hasBackup(id)) {
      // The next job, and the phone has not saved the sent one: that draft stays where it is until it does.
      place = { slot: crypto.randomUUID(), known: new Set() };
      versions = {};
    }
    handedTo = null;
    stored = {};
  }
  const changed = FIELDS.filter((f) => !same(f));
  if (changed.length === 0) return true;
  const savedAt = Date.now();
  const [business, from, current] = [owner, place, draftOf(capture)];
  const values: Partial<Draft> = {};
  for (const f of changed) Object.assign(values, { [f]: current[f] });
  stored = { ...stored, ...values };

  const record = (value: unknown, id?: string) => ((Array.isArray(value) ? value.length > 0 : value) ? { savedAt, value, id } : undefined);
  versions = { ...versions };
  for (const f of changed) versions[f] = record(current[f]) && (asLoaded(from, f, current) ?? crypto.randomUUID());
  const ids = versions;
  for (const id of Object.values(ids)) if (id) from.known.add(id);
  const kept = isEmpty(capture) ? undefined : { key: keyOf(current), of: ids };
  // What is captured after emptying it is another job, even with the same words.
  if (!kept) from.loaded = undefined;
  const answered = noteUnfinished(business, values, { slot: from.slot, known: from.known, ids, key: kept });
  saving.add(ids);
  try {
    await change(`draft/${business}/`, (saved) => {
      const slots = slotsOf(saved);
      if (hasUnseen(slots.get(from.slot), from.known)) {
        // Another tab saved there. What this one only opened, or emptied, is left to it.
        if (!kept || FIELDS.every((f) => !ids[f] || ids[f] === from.loaded?.ids[f])) return [];
        from.slot = [...slots].find(([, fields]) => !hasUnseen(fields, from.known))?.[0] ?? crypto.randomUUID();
      }
      const there = slots.get(from.slot);
      // Also what another tab deleted from it: a draft is always whole.
      const entries = FIELDS.filter((f) => changed.includes(f) || (there?.has(f) ? idOf(there.get(f)!) : undefined) !== ids[f]);
      return [
        ...entries.map((f): [string, unknown] => [inSlot(from.slot, f), ids[f] && record(current[f], ids[f])]),
        [inSlot(from.slot, "key"), record(kept)],
      ];
    });
    // The phone no longer has the saves before this one. One still on its way may bring back what the draft had when opened.
    const needed = new Set([...saving].flatMap((one) => Object.values(one)));
    for (const id of from.known) {
      if (!needed.has(id)) from.known.delete(id);
    }
    // An earlier save may have failed while this one was waiting.
    return FIELDS.every(same);
  } catch {
    const missing = { ...stored };
    for (const f of changed) if (missing[f] === values[f]) delete missing[f];
    stored = missing;
    return false;
  } finally {
    saving.delete(ids);
    answered();
  }
}

const draftOf = ({ photos, audio, seconds, note, example }: Capture): Draft => ({ photos: filesOf(photos), audio, seconds, note, example });

/** The save that field had when this tab opened the draft, if it is still the same: it is not a new one. */
function asLoaded({ loaded }: Place, field: Field, now: Draft): string | undefined {
  if (!loaded) return undefined;
  const equal = field === "photos" ? sameFiles(now.photos, loaded.draft.photos) : now[field] === loaded.draft[field];
  return equal ? loaded.ids[field] : undefined;
}

/**
 * The shipment with this id takes the draft. Returns what to delete from the phone in the same write that saves the
 * shipment: either both happen or neither does, so there is always a copy. What another tab saved there stays, also what
 * it saves afterwards with the ids the draft had: this one has not seen it.
 */
export function handOff(id: string): DraftKeys | undefined {
  if (!owner || (draftRead !== "ok" && draftRead !== "unasked")) return undefined;
  handedTo = { id, input: draftOf(capture) };
  const [business, from, sent] = [owner, place, [...place.known]];
  from.loaded = undefined;
  const keys = (saved: [key: string, value: unknown][]) => {
    const fields = slotsOf(saved, `draft/${business}/`).get(from.slot);
    return !fields || hasUnseen(fields, from.known) ? [] : [...fields.keys()].map((f) => `draft/${business}/${inSlot(from.slot, f)}`);
  };
  return Object.assign(keys, { deleted: () => sent.forEach((id) => from.known.delete(id)) });
}

/** The draft left on the phone, the first time it is asked for after loading the page. Null if there is none. */
export function readDraft(): Promise<Draft | null> {
  if (restored || !owner) return Promise.resolve(null);
  if (reading) return reading;
  const business = owner;
  // It already failed on this page: what is captured stays told while the phone is asked again.
  slowRead = draftRead !== "unasked";
  draftRead = "reading";
  const slow = setTimeout(() => {
    if (reading !== attempt) return;
    slowRead = true;
    tellIfOnlyHere();
  }, SLOW_READ_MS);
  const attempt = loadDraft(business).finally(() => {
    clearTimeout(slow);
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
  const expired = saved.filter(([, record]) => (record as { savedAt: number }).savedAt < limit).map(([key]) => key);
  if (expired.length) void write(expired.map((key) => [`draft/${key}`, undefined])).catch(() => {});

  const slots = slotsOf(saved.filter(([key]) => !expired.includes(key)), `${business}/`);
  const [latest] = [...slots].filter(([, fields]) => !isEmptyDraft(readSlot(fields))).sort(([, a], [, b]) => savedAtOf(b) - savedAtOf(a));
  if (!latest) {
    listOthers(slots);
    restored = true;
    if (!isEmpty(capture)) void saveCapture({});
    return null;
  }
  const draft = takeSlot(...latest);
  listOthers(slots);
  return draft;
}

const isEmptyDraft = ({ photos, audio, note }: Draft) => photos.length === 0 && audio === null && note.trim() === "";
function readSlot(fields: Slot): Draft {
  const saved = Object.fromEntries([...fields].filter(([field]) => (FIELDS as readonly string[]).includes(field)).map(([field, { value }]) => [field, value]));
  return { photos: [], audio: null, seconds: 0, note: "", example: false, ...saved };
}

/** From here on this tab saves in that slot, whose draft is going to the form. */
function takeSlot(slot: string, fields: Slot): Draft {
  const draft = readSlot(fields);
  const ids: Partial<Record<Field, string>> = {};
  for (const f of FIELDS) if (fields.has(f)) ids[f] = idOf(fields.get(f)!);
  place = { slot, known: new Set(Object.values(ids)), loaded: { draft, ids } };
  const { key, of } = (fields.get("key")?.value ?? {}) as { key?: string; of?: typeof versions };
  if (key && of && INPUT.every((f) => of[f] === ids[f])) identities.push({ ...draft, note: draft.note.trim(), key });
  return draft;
}

/** This page is sending it and the phone has not saved it as sent yet: it is not one more draft. */
function isBeingSent(fields: Slot): boolean {
  const { key } = (fields.get("key")?.value ?? {}) as { key?: string };
  return key !== undefined && hasBackup(key);
}

function listOthers(slots: Map<string, Slot>) {
  setOthers(
    [...slots]
      .filter(([slot, fields]) => (slot !== place.slot || hasUnseen(fields, place.known)) && !isBeingSent(fields))
      .map(([slot, fields]) => ({ ...readSlot(fields), slot, savedAt: savedAtOf(fields), ids: [...fields.values()].map(idOf) }))
      .filter((draft) => !isEmptyDraft(draft))
      .sort((a, b) => b.savedAt - a.savedAt)
  );
}

/** Looks again for the drafts of other tabs: they may have been saved, sent or deleted since. */
export async function findOtherDrafts(): Promise<void> {
  const business = owner;
  if (!business || !restored) return;
  const saved = await readAll(`draft/${business}/`).catch(() => null);
  if (saved && owner === business) listOthers(slotsOf(saved));
}

/**
 * Brings another draft to the form, which has to be empty. Null if it is no longer on the phone. `isFree` is asked once
 * the phone answers: a draft that does not get to the form stays as another one, and nothing is saved over it.
 */
export async function openOtherDraft(slot: string, isFree: () => boolean): Promise<Draft | null> {
  const business = owner;
  const saved = await readAll(`draft/${business}/`).catch(() => null);
  if (!saved || owner !== business || !isEmpty(capture) || !isFree()) return null;
  const slots = slotsOf(saved);
  const fields = slots.get(slot);
  identities = [];
  const draft = fields ? takeSlot(slot, fields) : null;
  if (draft) {
    stored = EMPTY;
    versions = {};
    handedTo = null;
  }
  listOthers(slots);
  return draft;
}

/**
 * A refused shipment goes back to being a draft, in a slot of its own, and from there to the form. `isFree` and `isOpen`
 * (its screen was not left) are asked once the phone answers. `form`: it goes there. `apart`: it is saved, for the next
 * screen that opens or as another draft. `kept`: nothing changed, it is still a shipment. `unsaved`: neither, and the
 * shipment is not on the phone either.
 */
export async function returnToDraft(
  shipment: Omit<Shipment, "createdAt">,
  isFree: () => boolean,
  isOpen: () => boolean
): Promise<"form" | "apart" | "kept" | "unsaved"> {
  const business = owner;
  // The draft being read is about to take the form.
  if (!business || draftReadState() === "reading") return "kept";
  const [slot, savedAt] = [crypto.randomUUID(), Date.now()];
  const fields = new Map<string, DraftRecord>();
  for (const f of FIELDS) {
    const value = shipment[f];
    if (Array.isArray(value) ? value.length > 0 : value) fields.set(f, { savedAt, value, id: crypto.randomUUID() });
  }
  const of = Object.fromEntries([...fields].map(([f, { id }]) => [f, id]));
  fields.set("key", { savedAt, value: { key: shipment.key, of } });
  const saved = await giveBack(shipment.id, [...fields].map(([f, record]) => [`draft/${business}/${inSlot(slot, f)}`, record]));
  if (owner !== business) return "kept";
  if (!saved) return isOpen() && isFree() && getUnsaved().some((i) => i.id === shipment.id) ? "unsaved" : "kept";
  const free = isFree() && draftReadState() !== "reading";
  const toForm = free && isOpen();
  // The screen was left with nothing else captured: the next one reads the phone, as when the page is opened.
  const toNext = free && left && isEmpty(capture);
  if (toForm || toNext) {
    keepKey(shipment);
    takeSlot(slot, fields);
    stored = EMPTY;
    versions = {};
    handedTo = null;
    draftRestored();
  }
  void findOtherDrafts();
  if (toNext) [restored, draftRead] = [false, "unasked"];
  return toForm ? "form" : "apart";
}

/** Deletes another draft, as it was shown: what its tab has saved since stays. */
export async function discardOtherDraft({ slot, savedAt, ids }: OtherDraft): Promise<void> {
  const business = owner;
  await change(`draft/${business}/`, (saved) => {
    const fields = slotsOf(saved).get(slot);
    return fields && savedAtOf(fields) === savedAt && !hasUnseen(fields, new Set(ids)) ? [...fields.keys()].map((f) => [inSlot(slot, f), undefined]) : [];
  }).catch(() => {});
  await findOtherDrafts();
}

/** The screen already used (or ruled out) the draft of the phone. */
export const draftRestored = () => {
  restored = true;
  draftRead = "ok";
};
