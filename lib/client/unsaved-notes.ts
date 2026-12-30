/**
 * What is typed in a form, from the moment it is typed until IndexedDB has it. IndexedDB answers later, or never, and
 * closing the page or leaving the screen before that lost it. localStorage saves at once. Each open form has its own
 * key, so that two tabs do not replace each other's.
 */
const PREFIX = "coti:unsaved/";

/** `was`: the text it takes the place of, if it began as one that was left before. */
export type Note = { savedAt: number; shape: number; text: string; by: string; was?: string };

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

/** All of them, of every user. One that cannot be read is deleted. */
export function readNotes(): { user: string; form: string; saved: Note }[] {
  const found: ReturnType<typeof readNotes> = [];
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((key) => key?.startsWith(PREFIX));
    for (const key of keys as string[]) {
      try {
        const saved = JSON.parse(localStorage.getItem(key)!) as Note;
        const [user, ...form] = key.slice(PREFIX.length, -(saved.by.length + 1)).split("/");
        found.push({ user, form: form.join("/"), saved });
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
