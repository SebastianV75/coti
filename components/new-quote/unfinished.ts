import { hasUnseen, idOf, inSlot, slotsOf, type DraftRecord } from "@/components/new-quote/draft-slots";
import { change as changeSaved, pageMark, readAll } from "@/lib/client/local-db";

/**
 * Changes to the draft that IndexedDB has not finished saving. It answers later, and closing or reloading the page
 * cancels whatever is halfway: what was just deleted came back, and the last thing written was missing. localStorage
 * saves at once, so each change waits here until IndexedDB has it. Photos and voices do not fit: only that they were
 * removed is noted, not the new ones.
 */
const KEY = "coti:unfinished-draft";

type Fields = { photos: File[]; audio: Blob | null; seconds: number; note: string; example: boolean };
/** `key`: the one saved with the draft, so that what is completed here still makes the same quote. */
type Field = keyof Fields | "key";
/**
 * `mark`: see `pageMark`. Whatever a page from before a deletion noted here is deleted work too. It is missing when the
 * phone had not answered that page yet: it could not hold anything from before the deletion.
 * `id`: the one it will have once saved. Undoing gives a field the id it had, so `noted` tells apart the times it was noted.
 */
type Change = { id: string; savedAt: number; value: unknown; mark?: string | null; noted?: string };
type Changes = Partial<Record<Field, Change>>;
/**
 * What one page left halfway, and in which slot. `known`: the saves it had seen there. What an older version of Coti
 * noted has no page, no slot and no `known`: there was a single draft.
 */
type Unfinished = { business: string; changes: Changes; page?: string; slot?: string; known?: string[] };
/** Where a change is going to be saved, and the id each field will have there. */
type Destination = { slot: string; known: Iterable<string>; ids: Partial<Record<Field, string>>; key: unknown };

let page: string | undefined;
/** Two tabs note here: each one only replaces and forgets its own. */
const thisPage = () => (page ??= crypto.randomUUID());
/** What was noted of the drafts that this page is sending. */
const sent = new Set<string>();

function load(): Unfinished[] {
  try {
    const left = JSON.parse(localStorage.getItem(KEY) ?? "null") as Unfinished[] | Unfinished | null;
    return (Array.isArray(left) ? left : [left]).filter((l): l is Unfinished => Boolean(l?.changes));
  } catch {
    return [];
  }
}
const loadOf = (business: string) => load().filter((left) => left.business === business);
const only = (all: Unfinished[], keep: (change: Change) => boolean): Unfinished[] =>
  all.map((left) => ({ ...left, changes: Object.fromEntries(Object.entries(left.changes).filter(([, change]) => keep(change))) }));
/** What is in a shipment of this page is not a draft meanwhile. */
const notSent = (all: Unfinished[]) => only(all, (change) => !sent.has(timeOf(change)));

function store(all: Unfinished[]) {
  const left = all.filter(({ changes }) => Object.keys(changes).length > 0);
  try {
    if (left.length > 0) localStorage.setItem(KEY, JSON.stringify(left));
    else localStorage.removeItem(KEY);
  } catch {
    // Without space or in private mode: what is saved is only what IndexedDB gets to finish.
  }
}

/** An older version of Coti did not number the times. */
const timeOf = ({ noted, id }: Change) => noted ?? id;
const timesOf = (left: Unfinished[]) => new Set(left.flatMap(({ changes }) => Object.values(changes).map(timeOf)));

/** IndexedDB already has these changes, or refused them. A later change to the same field stays. */
function settle(done: ReadonlySet<string>) {
  if (done.size === 0) return;
  store(only(load(), (change) => !done.has(timeOf(change))));
}

const nameOf = (file: File) => `${file.name}/${file.size}/${file.lastModified}`;

/** Notes what is about to be saved. Returns what to call when IndexedDB answers, whatever it says. */
export function noteUnfinished(business: string, values: Partial<Fields>, to?: Destination): () => void {
  const left = loadOf(business);
  const [mark, savedAt] = [pageMark(), Date.now()];
  const changes = { ...left.find((l) => l.page === thisPage())?.changes };
  const mine: Changes = {};
  for (const [field, value] of Object.entries(values) as [Field, unknown][]) {
    // A new recording does not fit here, but it does cancel that the previous one was removed.
    if (field === "audio" && value !== null) delete changes.audio;
    else mine[field] = { id: to?.ids[field] ?? crypto.randomUUID(), noted: crypto.randomUUID(), savedAt, mark, value: field === "photos" ? (value as File[]).map(nameOf) : value };
  }
  if (to) mine.key = { id: crypto.randomUUID(), savedAt, mark, value: to.key };
  const noted: Unfinished = { business, page: thisPage(), slot: to?.slot, known: to && [...to.known], changes: { ...changes, ...mine } };
  store([...left.filter((l) => l.page !== thisPage()), noted]);
  return () => settle(new Set(Object.values(mine).map(timeOf)));
}

/** What this page has noted so far. Whoever calls the result says that it is no longer needed. */
export function notedSoFar(business: string): () => void {
  const noted = timesOf(loadOf(business).filter((left) => left.page === thisPage()));
  return () => settle(noted);
}

/**
 * What this page has noted belongs to the draft that is being sent, and what it notes from now on, to the next job.
 * Call the result once the shipment is saved, or is no longer one. If the page closes before that, it comes back.
 */
export function handOver(business: string): () => void {
  const noted = timesOf(loadOf(business).filter((left) => left.page === thisPage()));
  page = undefined;
  for (const time of noted) sent.add(time);
  return () => {
    settle(noted);
    for (const time of noted) sent.delete(time);
  };
}

/** Whoever deletes their work from the phone deletes this too: it holds the words of the note. */
export const forgetUnfinished = (business: string) => store(load().filter((left) => left.business !== business));

/** The value a field should have, given what IndexedDB has. */
function finished(field: Field, { value }: Change, saved: unknown): unknown {
  if (field !== "photos") return value || undefined;
  const kept = [...(value as string[])];
  const photos = ((saved as File[] | undefined) ?? []).filter((file) => {
    const i = kept.indexOf(nameOf(file));
    if (i >= 0) kept.splice(i, 1);
    return i >= 0;
  });
  if (photos.length === (saved as File[] | undefined)?.length) return saved;
  return photos.length > 0 ? photos : undefined;
}

const CAPTURED = ["photos", "audio", "note"];

/**
 * What has to change in the draft of `business` to have what those pages left halfway. If another tab took the slot
 * meanwhile, what was written goes to its own, with the same name for whoever completes it.
 */
function completed(business: string, saved: Iterable<[key: string, value: unknown]>, left: Unfinished[]) {
  const draft = new Map(saved) as Map<string, DraftRecord>;
  const changed = new Map<string, DraftRecord | undefined>();
  const put = (key: string, record: DraftRecord | undefined) => {
    if (record) draft.set(key, record);
    else draft.delete(key);
    changed.set(key, record);
  };
  const slots = () => slotsOf(draft, `${business}/`);
  for (const one of left) {
    const present = slots();
    const there = new Set([...present.values()].flatMap((fields) => [...fields.values()].map(idOf)));
    let slot = one.slot ?? "";
    if (one.known && hasUnseen(present.get(slot), new Set(one.known))) {
      // Only the note fits there whole: without it there is nothing to keep apart.
      const { note } = one.changes;
      if (!note || there.has(note.id) || !String(note.value).trim()) continue;
      slot = note.id;
    }
    const base = `${business}/${inSlot(slot, "")}`;
    let touched = false;
    for (const [field, change] of Object.entries(one.changes) as [Field, Change][]) {
      if (there.has(change.id)) continue;
      const old = draft.get(base + field)?.value;
      const value = finished(field, change, old);
      if (value === old) continue;
      put(base + field, value === undefined ? undefined : { savedAt: change.savedAt, value, id: change.id });
      touched = true;
    }
    // Without photos, voice or note there is no draft: the rest (its key, the seconds) goes too.
    const fields = slots().get(slot);
    if (touched && fields && !CAPTURED.some((field) => fields.has(field))) for (const field of fields.keys()) put(base + field, undefined);
  }
  return { draft, changed };
}

/**
 * What the phone has under `draft/`, with what earlier pages left halfway, which is saved too. What is unfinished
 * is looked at right away: whoever calls this may change the draft while the phone answers.
 */
export async function readFinished(business: string): Promise<[key: string, value: unknown][]> {
  const left = notSent(loadOf(business));
  const saved = await readAll("draft/");
  if (left.length === 0) return saved;
  const mark = pageMark();
  const isDeleted = (change: Change) => change.mark !== undefined && change.mark !== mark;
  settle(new Set(left.flatMap(({ changes }) => Object.values(changes).filter(isDeleted).map(timeOf))));
  const alive = (all: Unfinished[]) => only(all, (change) => !isDeleted(change));

  const { draft, changed } = completed(business, saved, alive(left));
  if (changed.size === 0) settle(timesOf(left));
  else {
    let done = new Set<string>();
    // The page that noted it may still be open: with what is noted, and saved, by the time the phone gets to it. What
    // was noted since in another slot is not left halfway: its page is going to save it.
    const wasLeft = (one: Unfinished) => left.some((l) => l.page === one.page && l.slot === one.slot);
    void changeSaved("draft/", (now) => {
      const still = alive(notSent(loadOf(business))).filter(wasLeft);
      done = timesOf(still);
      return [...completed(business, now, still).changed];
    }).then(
      () => settle(done),
      () => {}
    );
  }
  return [...draft];
}
