import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { change, erase, pageIsOld, readAll, write } from "@/lib/client/local-db";
import { dropNotes, eraseNotes, isOlder, isOver, note, noteGone, readNotes, type Note, type Older } from "@/lib/client/unsaved-notes";

/**
 * What someone typed in a form and has not saved, kept on the phone: going back, reloading or a call that closes the
 * page does not lose it. It holds names, phones and prices, so each user has their own: another account on the same
 * phone does not see it, and signing out can delete it.
 *
 * Its prefix is not the one of the /nueva draft (`draft/`, components/new-quote/capture.ts), which reads everything
 * under it as a capture.
 */
const PREFIX = "unsaved/";
/** Same as the /nueva draft: what nobody came back for is deleted, whoever's it is. */
const DAYS = 30;
/** Raise it when a form changes the shape of what it keeps: an older one is not read. */
const SHAPE = 1;

/** `by`: the form that wrote it. What an older version kept does not have it. */
type Saved = { savedAt: number; shape: number; text: string; by?: string };
/** One that is shown: if IndexedDB did not get to save it, what it takes the place of may still be there. */
type Shown = Saved & Pick<Note, "over">;
/** Where one goes when its form already has another one kept: `quote/<id>/extra#<any>`. */
const APART = "#";

/** After deleting it to sign out, what is still on screen is not kept again. */
let paused = false;
const onPause = new Set<() => void>();
function setPaused(now: boolean) {
  paused = now;
  onPause.forEach((react) => react());
}
const listenPause = (react: () => void) => {
  onPause.add(react);
  return () => void onPause.delete(react);
};

/** What this user has waiting, by the name of its form. The newest goes first. */
export const readUnsaved = async (user: string) => new Map([...(await readSaved(user))].map(([form, { text }]) => [form, text]));

const isExpired = ({ savedAt, shape }: Partial<Saved>) => !savedAt || savedAt < Date.now() - DAYS * 24 * 3600 * 1000 || shape !== SHAPE;
const isOld = (one: Partial<Saved>) => isExpired(one) || typeof one.text !== "string";

let last = 0;
/**
 * The time, never the same twice in a page nor before what was read, even if the clock of the phone goes back: it says
 * which version is the newer one.
 */
const now = () => (last = Math.max(Date.now(), last + 1));

async function readSaved(user: string): Promise<Map<string, Shown>> {
  const mine = new Map<string, Saved>();
  const old: string[] = [];
  for (const [key, value] of await readAll(PREFIX)) {
    if (isOld(value ?? {})) old.push(key);
    else if (key.startsWith(`${user}/`)) mine.set(key.slice(user.length + 1), value as Saved);
  }
  if (old.length) void write(old.map((key) => [PREFIX + key, undefined])).catch(() => {});
  return withNotes(user, mine);
}

/** `mine` with what IndexedDB did not get to save or to delete, which is done now. */
function withNotes(user: string, mine: Map<string, Shown>): Map<string, Shown> {
  const notes = readNotes();
  for (const { savedAt } of [...mine.values(), ...notes.map((one) => one.saved)]) last = Math.max(last, savedAt || 0);
  for (const { user: owner, form, saved } of notes) {
    const inForm = [...mine].filter(([key]) => isIn(form, key));
    const newer = inForm.some(([, one]) => one.by === saved.by && one.savedAt > saved.savedAt);
    if (isExpired(saved) || newer) dropNotes(owner, (at, { by }) => at === form && by === saved.by);
    else if (owner === user) {
      const older = inForm.filter(([, one]) => isOver(saved, one)).map(([key]) => key);
      older.forEach((key) => mine.delete(key));
      if (saved.text !== undefined) mine.set(older[0] ?? form + APART + saved.by, saved as Shown);
      void finish(user, form, saved).catch(() => {});
    }
  }
  return new Map([...mine].sort(([, a], [, b]) => b.savedAt - a.savedAt));
}

/** Keeps the text of a form, or deletes it with `undefined`. */
export async function keepUnsaved(user: string, form: string, text: string | undefined): Promise<void> {
  if (paused && text !== undefined) return;
  await write([[`${PREFIX}${user}/${form}`, text === undefined ? undefined : toKeep(text)]]);
}
const toKeep = (text: string, by?: string): Saved => ({ savedAt: now(), shape: SHAPE, text, ...(by && { by }) });

/**
 * The same for a form that can have several left. It only takes the place of the ones that are `own`; if another one is
 * where it would go, it goes apart. `still`: whether it still has to be done when its turn comes.
 */
function keepApart(user: string, form: string, one: Saved | undefined, own: (saved: Saved) => boolean, still = () => true): Promise<void> {
  return change(`${PREFIX}${user}/${form}`, (all) => {
    if ((paused && one) || !still()) return [];
    const saved = all.filter(([place]) => isOne(place));
    const mine = saved.filter(([, value]) => value && own(value as Saved)).map(([place]) => place);
    const place = mine[0] ?? (saved.some(([at]) => at === "") ? APART + crypto.randomUUID() : "");
    return [...mine.map((at): [string, undefined] => [at, undefined]), ...(one ? [[place, one] as [string, Saved]] : [])];
  });
}

/**
 * Does what a page noted and closed before the phone had done it. That page may still be open, and have changed it
 * since. What was sent or cancelled is only taken out.
 */
async function finish(user: string, form: string, saved: Note): Promise<void> {
  const { savedAt, shape, text, by } = saved;
  const isIt = (at: string, one: Note) => at === form && one.by === by && one.savedAt === savedAt && one.text === text;
  const still = () => readNotes().some((one) => one.user === user && isIt(one.form, one.saved));
  await keepApart(user, form, text === undefined ? undefined : { savedAt, shape, text, by }, (one) => isOver(saved, one), still);
  dropNotes(user, isIt);
}
/** Whether a key, without the name of the form, is one of its places and not another form whose name begins the same. */
const isOne = (place: string) => place === "" || place.startsWith(APART);
const isIn = (form: string, key: string) => key.startsWith(form) && isOne(key.slice(form.length));

/** Deletes `text` once it is saved, and nothing else that is written in that form. */
export const forgetSaved = (user: string, form: string, text: string): Promise<void> => forgetAll(user, form, [{ savedAt: now(), text }]);

/**
 * Deletes what was sent or cancelled, with all its older versions: any of them would come back as another extra to
 * charge. It is noted first, so if IndexedDB cannot delete it now, whoever reads the form next does not see it either.
 */
function forgetAll(user: string, form: string, over: Older[]): Promise<void> {
  const gone: Note = { savedAt: now(), shape: SHAPE, by: crypto.randomUUID(), over };
  noteGone(user, form, gone);
  return finish(user, form, gone);
}

/**
 * Deletes everything this user has waiting. Until `resumeUnsaved`, this page keeps nothing else. `rest`: what else is
 * deleted with it. The notes go last, because that may be what leaves no space for the mark that stops the other tabs.
 */
export async function eraseUnsaved(user: string, rest?: () => Promise<void>): Promise<void> {
  setPaused(true);
  await erase([`${PREFIX}${user}/`]);
  await rest?.();
  eraseNotes(user);
}
/** The session did not close after all: what was written meanwhile is kept now. */
export const resumeUnsaved = () => setPaused(false);

/** What was kept, or null if it cannot be read or something is missing: then it is as if there were nothing. */
export function parseUnsaved<T>(text: string, valid: (saved: unknown) => saved is T): T | null {
  try {
    const saved: unknown = JSON.parse(text);
    return valid(saved) ? saved : null;
  } catch {
    return null;
  }
}

/**
 * Keeps `current` on the phone while it changes; `undefined` is nothing to save, and deletes it. `recover` gets what was
 * left the last time, once, when the page opens, if it is still `valid`. If the phone does not let it be read or
 * saved, the form works the same without this. `forget` deletes it before leaving the page for good.
 *
 * Two tabs, or writing before the phone answers, can leave several of the same form. With `apart` none is lost: a form
 * only replaces or deletes what it wrote or showed, and `others` is how many are left that it does not show. They are
 * looked for again when `turn` changes, and if the form is empty `recover` gets the newest. What is typed is noted at
 * once in localStorage, and `unsaved` is whether the phone is not keeping it in any way. There `forget` is for what was
 * just sent: the form goes on, and it works even if its screen is gone.
 */
export function useUnsaved<T>(
  user: string,
  form: string,
  current: T | undefined,
  valid: (saved: unknown) => saved is T,
  recover: (saved: T) => void,
  several?: { apart: true; turn: unknown }
): { forget: () => Promise<void>; others: number; unsaved: boolean } {
  const [ready, setReady] = useState(false);
  const [others, setOthers] = useState(0);
  const [refused, setRefused] = useState(false);
  const isPaused = useSyncExternalStore(listenPause, () => paused, () => false);
  const { apart = false, turn } = several ?? {};
  const [me] = useState(() => crypto.randomUUID());
  /** What `recover` got and all the older versions of it, until IndexedDB no longer has any. */
  const shown = useRef<Older[]>([]);
  /** What the phone has. Null if it could not be saved: the next change tries again. */
  const kept = useRef<string | undefined | null>(undefined);
  const finished = useRef(false);
  /** How many times it was tried to save. Only the last one says whether the phone keeps it. */
  const tries = useRef(0);
  /** Counts since the phone stopped keeping what is written, however many times it changes meanwhile. */
  const late = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const text = current === undefined ? undefined : JSON.stringify(current);
  const onRead = useEffectEvent((all: Map<string, Shown>) => {
    setReady(true);
    if (!apart) {
      const saved = all.get(form)?.text;
      kept.current = saved;
      const left = saved === undefined ? null : parseUnsaved(saved, valid);
      if (left) recover(left);
      return;
    }
    let empty = current === undefined;
    let left = 0;
    for (const [key, saved] of all) {
      if (!isIn(form, key) || saved.by === me || shown.current.some((older) => isOlder(older, saved))) continue;
      const one = parseUnsaved(saved.text, valid);
      const versions: Older[] = [...(saved.over ?? []), { savedAt: saved.savedAt, text: saved.text, by: saved.by }];
      if (!one) void forgetAll(user, form, versions).catch(() => {});
      else if (!empty) left++;
      else {
        empty = false;
        kept.current = saved.text;
        shown.current = [...shown.current, ...versions];
        recover(one);
      }
    }
    setOthers(left);
  });

  useEffect(() => {
    // Signing out is deleting what the phone had. If it does not finish, the same text has to be saved again.
    if (paused && text !== undefined) kept.current = null;
    // Keeping one apart does not touch what is there, so it does not wait to know it.
    if ((!ready && !apart) || finished.current || paused || text === kept.current) return;
    kept.current = text;
    const failed = () => {
      if (kept.current === text) kept.current = null;
    };
    if (!apart) return void keepUnsaved(user, form, text).catch(failed);
    const over = shown.current;
    const mine = ++tries.current;
    // From here on, the same text is another tab's.
    const done = () => {
      if (shown.current === over) shown.current = [];
    };
    const settled = () => {
      clearTimeout(late.current);
      late.current = undefined;
    };
    if (text === undefined) {
      settled();
      return void forgetAll(user, form, [...over, { savedAt: now(), by: me }]).then(() => {
        done();
        if (tries.current === mine) setRefused(false);
      }, failed);
    }
    const one: Note & Saved = { ...toKeep(text), by: me };
    const newest = { ...one, over };
    const noted = note(user, form, newest);
    if (noted) dropNotes(user, (at, saved) => at === form && saved.by !== me && isOver(newest, saved));
    // IndexedDB takes 3 s to be given up for dead: with nothing noted either, that is too long to say nothing.
    if (noted) settled();
    else late.current ??= setTimeout(() => setRefused(true), 300);
    const own = (saved: Older) => saved.by === me || isOver(newest, saved);
    keepApart(user, form, one, own).then(
      () => {
        done();
        // A newer one of this form stays until its turn, even if it says the same.
        dropNotes(user, (at, saved) => at === form && isOver(newest, saved));
        if (tries.current !== mine) return;
        settled();
        setRefused(false);
      },
      () => {
        if (tries.current === mine) {
          settled();
          setRefused(!noted || pageIsOld);
        }
        failed();
        if (pageIsOld) dropNotes(user, (at, saved) => at === form && saved.by === me);
      }
    );
    // `turn`: what the phone did not take is tried again when the form opens.
  }, [ready, user, form, text, apart, me, isPaused, turn]);

  // After the one that saves: what was just thrown away is no longer there when it reads.
  useEffect(() => {
    let active = true;
    // What was noted can be read even if IndexedDB fails or never answers.
    const withoutIt = () => {
      if (active && apart) onRead(withNotes(user, new Map()));
    };
    const late = setTimeout(withoutIt, 3500);
    readSaved(user)
      .then((all) => {
        if (active) onRead(all);
      }, withoutIt)
      .finally(() => clearTimeout(late));
    return () => {
      active = false;
      clearTimeout(late);
    };
  }, [user, form, turn, apart]);

  async function forget() {
    if (apart) return forgetAll(user, form, [...shown.current, { savedAt: now(), by: me, text }]).catch(() => {});
    finished.current = true;
    const deleted = keepUnsaved(user, form, undefined).catch(() => {});
    // If the phone has not answered yet, leaving does not wait for it.
    if (ready) await deleted;
  }
  return { forget, others, unsaved: text !== undefined && (isPaused || refused) };
}
