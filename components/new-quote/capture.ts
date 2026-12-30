import { hasUnseen, idOf, inSlot, savedAtOf, slotsOf, type Slot } from "@/components/new-quote/draft-slots";
import { notedSoFar, noteUnfinished, readFinished } from "@/components/new-quote/unfinished";
import { change, readAll, write } from "@/lib/client/local-db";
import { forgetBackup, hasBackup, takeBack, type DraftKeys, type Shipment } from "@/lib/client/outbox";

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
 * `voiceless`: the one to go on without the voice if it cannot be heard. If the same photos and note were a draft
 * before recording it, another tab may have that one, and it is its key.
 */
type Identity = { key: string; voiceless: string; photos: File[]; audio: Blob | null; note: string };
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
/** Where what is written goes while the draft of the phone has not been read. */
let apart: Place = { slot: crypto.randomUUID(), known: new Set() };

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

/** What to say of the photos that were not added because their screen was left before they were ready. */
let photosLeftOut: string | null = null;
export const getPhotosLeftOut = () => photosLeftOut;
export function setPhotosLeftOut(notice: string | null) {
  if (notice === photosLeftOut) return;
  photosLeftOut = notice;
  watchers.forEach((notify) => notify());
}

/**
 * Shipments that go back to the form. Their copy on the phone is deleted in the same write that saves them as a draft.
 * `whole`: everything they had has already reached the form, so what is missing afterwards was taken out by the person.
 */
type Returned = { key: string; input: Input; copy: DraftKeys; whole: boolean };
let returned: Returned[] = [];
export function returnToDraft({ key, photos, audio, note }: Input & { key: string }) {
  returned.push({ key, input: { photos, audio, note }, copy: takeBack(key), whole: false });
}
const words = (text: string) => text.trim().replace(/\s+/g, " ");
/** The ones that are in what is captured. */
function arrived(): Returned[] {
  const { photos, audio, note } = draftOf(capture);
  for (const one of returned) {
    const { input } = one;
    one.whole ||= input.photos.every((file) => photos.includes(file)) && (!input.audio || input.audio === audio) && words(note).includes(words(input.note));
  }
  return returned.filter((one) => one.whole);
}

/** The shipment that took the draft. Until something else is captured, what the phone has under `draft/` is its backup. */
let handedTo: { key: string; input: Input } | null = null;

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
  returned = [];
  place = { slot: "", known: new Set() };
  apart = { slot: crypto.randomUUID(), known: new Set() };
  setOthers(NO_OTHERS);
  setOnlyHere(false);
  setPhotosLeftOut(null);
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
  place = apart;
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

function identify({ photos, audio, note }: Input): Identity {
  const text = note.trim();
  const alike = identities.filter((i) => sameFiles(i.photos, photos) && i.note === text);
  let found = alike.find((i) => i.audio === audio);
  if (!found) {
    const before = alike.find((i) => !i.audio)?.key ?? alike.find((i) => i.voiceless !== i.key)?.voiceless;
    const key = (!audio && before) || crypto.randomUUID();
    found = { key, voiceless: before ?? key, photos, audio, note: text };
  }
  identities = [found, ...identities.filter((i) => i !== found)].slice(0, MAX_IDENTITIES);
  return found;
}

const keysOf = (input: Input) => {
  const { key, voiceless } = identify(input);
  return { key, voiceless };
};

/** The key to send this input with. */
export function keyOf(input: Input, withoutVoice = false): string {
  return identify(input)[withoutVoice ? "voiceless" : "key"];
}

/**
 * That quote comes back to the form with its keys: another tab may still send it, and it has to be the same one.
 * Returns the one of the whole input. If it was going without the voice, the key it had is the one to go without it.
 */
export function keepKey({ key, voiceless = key, withoutVoice, photos, audio, note }: Shipment): string {
  const whole = withoutVoice && audio ? crypto.randomUUID() : key;
  identities = [{ key: whole, voiceless: withoutVoice ? key : voiceless, photos, audio, note: note.trim() }, ...identities];
  return whole;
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
  // While the phone is being read it is not known yet.
  setOnlyHere(liveDraft().unsaved && draftRead !== "reading");
  return saved;
}

/**
 * With the draft of the phone unread, the words go at least to localStorage, which answers at once. They stop being
 * there when they are sent, or when they are saved with the rest. True if there was nothing else to save.
 */
function keepWords(business: string): boolean {
  const current = draftOf(capture);
  const { note, photos, audio } = current;
  if (note.trim()) {
    const ids = { note: crypto.randomUUID() };
    apart.known.add(ids.note);
    // The photos and the voice are not there: without them it would be another quote.
    const key = photos.length > 0 || audio ? undefined : { ...keysOf(current), of: ids };
    noteUnfinished(business, { note }, { slot: apart.slot, known: apart.known, ids, key });
  } else notedSoFar(business)();
  return isEmpty(capture);
}

async function save(changes: Partial<Capture>): Promise<boolean> {
  capture = { ...capture, ...changes };
  if (!owner) return true;
  if (draftRead !== "ok" && draftRead !== "unasked") {
    if (left && draftRead !== "reading" && !isEmpty(capture)) keepApart();
    else return keepWords(owner);
  }
  if (handedTo) {
    // The outbox already moved the draft; if it could not, the draft is the only copy that survives closing the app.
    if (isEmpty(capture)) return true;
    const { key, input } = handedTo;
    if (sameInput(input, draftOf(capture))) forgetBackup(key);
    else if (hasBackup(key)) {
      // The next job, and the phone has not saved the sent one: that draft stays where it is until it does.
      place = { slot: crypto.randomUUID(), known: new Set() };
      versions = {};
    }
    handedTo = null;
    stored = {};
  }
  const changed = FIELDS.filter((f) => !same(f));
  if (changed.length === 0) return true;
  const back = arrived();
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
  const kept = isEmpty(capture) ? undefined : { ...keysOf(current), of: ids };
  const answered = noteUnfinished(business, values, { slot: from.slot, known: from.known, ids, key: kept });
  saving.add(ids);
  try {
    // Only to delete the copy of a shipment does it need to see more than the drafts.
    const [prefix, draft] = back.length > 0 ? ["", `draft/${business}/`] : [`draft/${business}/`, ""];
    await change(prefix, (saved) => {
      const slots = slotsOf(saved, draft);
      if (hasUnseen(slots.get(from.slot), from.known)) {
        // Another tab saved there. What this one only opened, or emptied, is left to it.
        if (!kept || FIELDS.every((f) => !ids[f] || ids[f] === from.loaded?.ids[f])) return [];
        from.slot = [...slots].find(([, fields]) => !hasUnseen(fields, from.known))?.[0] ?? crypto.randomUUID();
      }
      const there = slots.get(from.slot);
      // Also what another tab deleted from it: a draft is always whole.
      const entries = FIELDS.filter((f) => changed.includes(f) || (there?.has(f) ? idOf(there.get(f)!) : undefined) !== ids[f]);
      const own = (f: Field | "key") => draft + inSlot(from.slot, f);
      const mine = new Set([...FIELDS, "key" as const].map(own));
      const copies = back.flatMap(({ copy }) => copy(saved)).filter((key) => !mine.has(key));
      return [
        ...copies.map((key): [string, undefined] => [key, undefined]),
        ...entries.map((f): [string, unknown] => [own(f), ids[f] && record(current[f], ids[f])]),
        [own("key"), record(kept)],
      ];
    });
    returned = returned.filter((one) => !back.includes(one));
    // The phone no longer has the saves before this one. One still on its way may bring back what the draft had when opened.
    const needed = new Set([...saving].flatMap((one) => Object.values(one)));
    for (const id of from.known) {
      if (changed.some((f) => ids[f] === id)) break;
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
 * The outbox takes the draft with this key. Returns what to delete from the phone in the same write that saves the
 * shipment: either both happen or neither does, so there is always a copy. What another tab saved there stays.
 */
export function handOff(key: string): DraftKeys | undefined {
  if (!owner) return undefined;
  // Sent again with the same key, its copy is the new shipment. The others go with the draft they had come back to.
  returned = returned.filter((one) => one.key !== key);
  const back = arrived();
  if (draftRead !== "ok" && draftRead !== "unasked") {
    // Its words stay where they are until the outbox has it: the next job does not go over them.
    apart = { slot: crypto.randomUUID(), known: new Set() };
    return undefined;
  }
  handedTo = { key, input: draftOf(capture) };
  const [business, from] = [owner, place];
  return (saved) => {
    const copies = back.flatMap(({ copy }) => copy(saved));
    const fields = slotsOf(saved, `draft/${business}/`).get(from.slot);
    return !fields || hasUnseen(fields, from.known) ? copies : [...copies, ...[...fields.keys()].map((f) => `draft/${business}/${inSlot(from.slot, f)}`)];
  };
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
  const { key, voiceless, of } = (fields.get("key")?.value ?? {}) as { key?: string; voiceless?: string; of?: typeof versions };
  if (key && of && INPUT.every((f) => of[f] === ids[f])) {
    // The drafts of before were saved without the second one.
    identities.push({ ...draft, note: draft.note.trim(), key, voiceless: voiceless ?? key });
  }
  return draft;
}

/** This page is sending it and the phone has not saved it as sent yet: it is not one more draft. */
function isBeingSent(fields: Slot): boolean {
  const { key, voiceless } = (fields.get("key")?.value ?? {}) as { key?: string; voiceless?: string };
  return [key, voiceless].some((k) => k !== undefined && hasBackup(k));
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
