import { pageMark, readAll, write } from "@/lib/client/local-db";

/**
 * Changes to the draft that IndexedDB has not finished saving. It answers later, and closing or reloading the page
 * cancels whatever is halfway: what was just deleted came back, and the last thing written was missing. localStorage
 * saves at once, so each change waits here until IndexedDB has it. Photos and voices do not fit: only that they were
 * removed is noted, not the new ones.
 */
const KEY = "coti:unfinished-draft";

type Fields = { photos: File[]; audio: Blob | null; seconds: number; note: string; example: boolean };
type Field = keyof Fields;
/**
 * `mark`: see `pageMark`. Whatever a page from before a deletion noted here is deleted work too. It is missing when the
 * phone had not answered that page yet: it could not hold anything from before the deletion.
 */
type Change = { id: string; savedAt: number; value: unknown; mark?: string | null };
type Unfinished = { business: string; changes: Partial<Record<Field, Change>> };
type DraftRecord = { savedAt: number; value: unknown; id?: string };

function load(): Unfinished | null {
  try {
    const left = JSON.parse(localStorage.getItem(KEY) ?? "null") as Unfinished | null;
    return left?.changes ? left : null;
  } catch {
    return null;
  }
}

function store(left: Unfinished) {
  try {
    if (Object.keys(left.changes).length > 0) localStorage.setItem(KEY, JSON.stringify(left));
    else localStorage.removeItem(KEY);
  } catch {
    // Without space or in private mode: what is saved is only what IndexedDB gets to finish.
  }
}

/** IndexedDB already has these changes, or refused them. A later change to the same field stays. */
function settle(business: string, done: Unfinished["changes"]) {
  const left = load();
  if (left?.business !== business) return;
  const changes = Object.entries(left.changes).filter(([field, { id }]) => done[field as Field]?.id !== id);
  store({ ...left, changes: Object.fromEntries(changes) });
}

const nameOf = (file: File) => `${file.name}/${file.size}/${file.lastModified}`;

/** Notes what is about to be saved. Returns what to call when IndexedDB answers, whatever it says. */
export function noteUnfinished(business: string, values: Partial<Fields>): () => void {
  const before = load();
  const [mark, savedAt] = [pageMark(), Date.now()];
  const changes = before?.business === business ? before.changes : {};
  const mine: Unfinished["changes"] = {};
  for (const [field, value] of Object.entries(values) as [Field, unknown][]) {
    // A new recording does not fit here, but it does cancel that the previous one was removed.
    if (field === "audio" && value !== null) delete changes.audio;
    else mine[field] = { id: crypto.randomUUID(), savedAt, mark, value: field === "photos" ? (value as File[]).map(nameOf) : value };
  }
  store({ business, changes: { ...changes, ...mine } });
  return () => settle(business, mine);
}

/**
 * What is noted now belongs to the draft that is being sent, also what another tab left halfway. Call the result once
 * the shipment is saved: it forgets that, so it does not bring the draft back. What is noted from now on stays.
 */
export function notedSoFar(business: string): () => void {
  const left = load();
  return () => {
    if (left?.business === business) settle(business, left.changes);
  };
}

/** Whoever deletes their work from the phone deletes this too: it holds the words of the note. */
export function forgetUnfinished(business: string) {
  if (load()?.business === business) store({ business, changes: {} });
}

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

/**
 * What the phone has under `draft/`, with what the previous page left halfway, which is saved too. What is unfinished
 * is looked at right away: whoever calls this may change the draft while the phone answers.
 */
export async function readFinished(business: string): Promise<[key: string, value: unknown][]> {
  const left = load();
  const saved = await readAll("draft/");
  if (left?.business !== business) return saved;
  const mark = pageMark();
  const changes = Object.entries(left.changes) as [Field, Change][];
  const deleted = changes.filter(([, change]) => change.mark !== undefined && change.mark !== mark);
  if (deleted.length > 0) settle(business, Object.fromEntries(deleted));
  const draft = new Map(saved);
  const entries: [field: string, DraftRecord | undefined][] = [];
  for (const [field, change] of changes) {
    if (deleted.some(([name]) => name === field)) continue;
    const key = `${business}/${field}`;
    const old = (draft.get(key) as DraftRecord | undefined)?.value;
    const value = finished(field, change, old);
    if (value === old) continue;
    const record = value === undefined ? undefined : { savedAt: change.savedAt, value, id: change.id };
    if (record) draft.set(key, record);
    else draft.delete(key);
    entries.push([field, record]);
  }
  // This page may have changed that field while the phone answered: its change is the latest.
  const now = load()?.changes ?? {};
  const pending = entries.filter(([field]) => now[field as Field]?.id === left.changes[field as Field]?.id);
  // Without photos, voice or note there is no draft: the rest (its key, the seconds) goes too.
  if (pending.length > 0 && pending.length === entries.length && !["photos", "audio", "note"].some((field) => draft.has(`${business}/${field}`))) {
    for (const key of [...draft.keys()].filter((key) => key.startsWith(`${business}/`))) {
      draft.delete(key);
      pending.push([key.slice(business.length + 1), undefined]);
    }
  }
  if (pending.length === 0) settle(business, left.changes);
  else {
    void write(pending.map(([field, record]) => [`draft/${business}/${field}`, record])).then(
      () => settle(business, left.changes),
      () => {}
    );
  }
  return [...draft];
}
