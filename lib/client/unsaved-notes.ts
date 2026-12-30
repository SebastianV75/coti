import { pageMark } from "@/lib/client/local-db";

/**
 * What is typed in a form, from the moment it is typed until IndexedDB has it. IndexedDB answers later, or never, and
 * closing the page or leaving the screen before that lost it. localStorage saves at once. Each open form has its own
 * key, so that two tabs do not replace each other's.
 */
const PREFIX = "coti:unsaved/";

/**
 * `was`: the text it takes the place of, if it began as one that was left before. `mark`: see `pageMark`. It is missing
 * when the phone had not answered that page yet.
 */
export type Note = { savedAt: number; shape: number; text: string; by: string; was?: string; mark?: string | null };

const keyOf = (user: string, form: string, by: string) => `${PREFIX}${user}/${form}#${by}`;

/** Whether the phone let it be saved. */
export function note(user: string, form: string, saved: Omit<Note, "mark">): boolean {
  try {
    localStorage.setItem(keyOf(user, form, saved.by), JSON.stringify({ ...saved, mark: pageMark() }));
    return true;
  } catch {
    return false;
  }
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
