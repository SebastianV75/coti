/**
 * What is typed in a form, from the moment it is typed until IndexedDB has it. IndexedDB answers later, or never, and
 * closing the page or leaving the screen before that lost it. localStorage saves at once. Each open form has its own
 * key, so that two tabs do not replace each other's.
 */
const PREFIX = "coti:unsaved/";

/** A version that something newer took the place of. With `by`, also everything that form had saved until `savedAt`. */
export type Older = { savedAt: number; text?: string; by?: string };
/**
 * `over`: all the older versions it takes the place of. IndexedDB may still have any of them, so whoever recovers the
 * note has to go on taking them out. Without `text`, what was there was sent or cancelled: only the taking out is left.
 */
export type Note = { savedAt: number; shape: number; text?: string; by: string; over?: Older[] };

/** Whether `one` is `older`, or something its form saved before it. */
export const isOlder = (older: Older, one: Older) =>
  (older.text !== undefined && older.text === one.text) || (older.by !== undefined && older.by === one.by && one.savedAt <= older.savedAt);
/** Whether `newer` takes the place of `one`. */
export const isOver = (newer: Omit<Note, "shape">, one: Older) => one.savedAt <= newer.savedAt && [newer, ...(newer.over ?? [])].some((older) => isOlder(older, one));

/** Changes every time someone deletes their work. A page from before that has the deleted work in memory: it notes nothing. */
const ERASED = "coti:unsaved-erased";
function currentMark(): string | null | undefined {
  try {
    return localStorage.getItem(ERASED);
  } catch {
    return undefined;
  }
}
/** The mark this page started with. */
let started = currentMark();

const keyOf = (user: string, form: string, by: string) => `${PREFIX}${user}/${form}#${by}`;

/** What was sent or cancelled and localStorage did not take either: at least this page knows it. */
const gone = new Map<string, Note>();

/** Notes that everything in `over` was sent or cancelled, until IndexedDB deletes it. */
export function noteGone(user: string, form: string, saved: Note) {
  // Their notes go first: on a full phone, this one fits in their place.
  dropNotes(user, (at, one) => at === form && isOver(saved, one));
  const short = saved.over?.map((older) => (older.by ? { ...older, text: undefined } : older));
  if (!note(user, form, saved) && !note(user, form, { ...saved, over: short })) gone.set(keyOf(user, form, saved.by), saved);
}

/** Whether the phone let it be saved. */
export function note(user: string, form: string, saved: Note): boolean {
  if (currentMark() !== started) return false;
  const key = keyOf(user, form, saved.by);
  try {
    localStorage.setItem(key, JSON.stringify(saved));
    if (currentMark() === started) return true;
    // Another tab deleted them between the check and the note.
    localStorage.removeItem(key);
  } catch {
    // It is not kept.
  }
  return false;
}

function placeOf(key: string, { by }: Note) {
  const [user, ...form] = key.slice(PREFIX.length, -(by.length + 1)).split("/");
  return { user, form: form.join("/") };
}

/** All of them, of every user. One that cannot be read is deleted. */
export function readNotes(): { user: string; form: string; saved: Note }[] {
  const found: ReturnType<typeof readNotes> = [...gone].map(([key, saved]) => ({ ...placeOf(key, saved), saved }));
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((key) => key?.startsWith(PREFIX));
    for (const key of keys as string[]) {
      try {
        const saved = JSON.parse(localStorage.getItem(key)!) as Note;
        found.push({ ...placeOf(key, saved), saved });
      } catch {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Without localStorage there are none.
  }
  return found;
}

/** Deletes the ones of that user that `which` says. */
export function dropNotes(user: string, which: (form: string, saved: Note) => boolean) {
  for (const { user: owner, form, saved } of readNotes()) {
    if (owner !== user || !which(form, saved)) continue;
    gone.delete(keyOf(user, form, saved.by));
    try {
      localStorage.removeItem(keyOf(user, form, saved.by));
    } catch {
      // It stays until the next time it is read.
    }
  }
}

/** Deletes all of that user, and keeps the other tabs from noting them again. */
export function eraseNotes(user: string) {
  // The mark goes first: a tab that notes after it sees it, and what it noted before is deleted here.
  const marked = leaveMark();
  dropNotes(user, () => true);
  // On a full phone it may only fit now. If it still does not, each tab finds out when IndexedDB refuses what it saves.
  if (!marked && leaveMark()) dropNotes(user, () => true);
}
function leaveMark(): boolean {
  const mark = crypto.randomUUID();
  try {
    localStorage.setItem(ERASED, mark);
    started = mark;
    return true;
  } catch {
    return false;
  }
}
