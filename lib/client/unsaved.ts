import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { change, erase, pageIsOld, readAll, write } from "@/lib/client/local-db";
import { dropNotes, eraseNotes, note, readNotes, type Note } from "@/lib/client/unsaved-notes";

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

const isOld = ({ savedAt, shape, text }: Partial<Saved>) =>
  !savedAt || savedAt < Date.now() - DAYS * 24 * 3600 * 1000 || shape !== SHAPE || typeof text !== "string";

async function readSaved(user: string): Promise<Map<string, Saved>> {
  const mine = new Map<string, Saved>();
  const old: string[] = [];
  for (const [key, value] of await readAll(PREFIX)) {
    if (isOld(value ?? {})) old.push(key);
    else if (key.startsWith(`${user}/`)) mine.set(key.slice(user.length + 1), value as Saved);
  }
  if (old.length) void write(old.map((key) => [PREFIX + key, undefined])).catch(() => {});
  return withNotes(user, mine);
}

/** `mine` with what IndexedDB did not get to save, which is saved now. */
function withNotes(user: string, mine: Map<string, Saved>): Map<string, Saved> {
  for (const { user: owner, form, saved } of readNotes()) {
    const inForm = [...mine].filter(([key]) => isIn(form, key));
    const newer = inForm.some(([, one]) => one.by === saved.by && one.savedAt > saved.savedAt);
    const place = inForm.find(([, one]) => isBefore(one, saved))?.[0] ?? form + APART + saved.by;
    if (isOld(saved) || newer) dropNotes(owner, (at, { by }) => at === form && by === saved.by);
    else if (owner === user) {
      mine.set(place, saved);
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
const toKeep = (text: string, by?: string): Saved => ({ savedAt: Date.now(), shape: SHAPE, text, ...(by && { by }) });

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

/** Whether a note takes the place of `one`: the same form wrote it before, or the note was written over it. */
const isBefore = (one: Saved, { savedAt, by, was }: Note) => one.savedAt <= savedAt && (one.by === by || one.text === was);

/** Saves what a page wrote and closed before the phone had it. That page may still be open, and have changed it since. */
async function finish(user: string, form: string, saved: Note): Promise<void> {
  const { savedAt, shape, text, by } = saved;
  const isIt = (at: string, one: Note) => at === form && one.by === by && one.text === text;
  const still = () => readNotes().some((one) => one.user === user && isIt(one.form, one.saved));
  await keepApart(user, form, { savedAt, shape, text, by }, (one) => isBefore(one, saved), still);
  dropNotes(user, isIt);
}
/** Whether a key, without the name of the form, is one of its places and not another form whose name begins the same. */
const isOne = (place: string) => place === "" || place.startsWith(APART);
const isIn = (form: string, key: string) => key.startsWith(form) && isOne(key.slice(form.length));

/** Deletes `text` once it is saved, and nothing else that is written in that form. */
export function forgetSaved(user: string, form: string, text: string): Promise<void> {
  dropNotes(user, (at, saved) => at === form && saved.text === text);
  return change(`${PREFIX}${user}/${form}`, (all) =>
    all.filter(([place, value]) => isOne(place) && (value as Saved | null)?.text === text).map(([place]) => [place, undefined])
  );
}

/** Deletes everything this user has waiting. Until `resumeUnsaved`, this page keeps nothing else. */
export async function eraseUnsaved(user: string): Promise<void> {
  setPaused(true);
  await erase([`${PREFIX}${user}/`]);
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
 * once in localStorage, and `unsaved` is whether the phone is not keeping it in any way.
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
  /** What `recover` got the last time, as the phone had it. */
  const shown = useRef<string | undefined>(undefined);
  /** What the phone has. Null if it could not be saved: the next change tries again. */
  const kept = useRef<string | undefined | null>(undefined);
  const finished = useRef(false);
  /** How many times it was tried to save. Only the last one says whether the phone keeps it. */
  const tries = useRef(0);
  const text = current === undefined ? undefined : JSON.stringify(current);
  const onRead = useEffectEvent((all: Map<string, Saved>) => {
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
    for (const [key, { text: saved, by }] of all) {
      if (!isIn(form, key) || by === me || saved === shown.current) continue;
      const one = parseUnsaved(saved, valid);
      if (!one) void forgetSaved(user, form, saved).catch(() => {});
      else if (!empty) left++;
      else {
        empty = false;
        kept.current = shown.current = saved;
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
    const was = shown.current;
    const mine = ++tries.current;
    const say = (it: boolean) => {
      if (tries.current === mine) setRefused(it);
    };
    const own = (saved: Saved) => saved.by === me || saved.text === text || saved.text === was;
    const one = text === undefined ? undefined : toKeep(text, me);
    const noted = one !== undefined && note(user, form, { ...one, by: me, was });
    if (!one) dropNotes(user, (at, saved) => at === form && own(saved));
    else if (noted) dropNotes(user, (at, saved) => at === form && saved.by !== me && saved.text === was);
    // IndexedDB takes 3 s to be given up for dead: with nothing noted either, that is too long to say nothing.
    const late = one && !noted ? setTimeout(() => say(true), 300) : undefined;
    keepApart(user, form, one, own).then(
      () => {
        clearTimeout(late);
        // From here on, the same text is another tab's.
        if (shown.current === was) shown.current = undefined;
        // A newer one of this form stays until its turn, even if it says the same.
        const done = ({ savedAt, text: its }: Saved) => savedAt < one!.savedAt || (savedAt === one!.savedAt && its === text);
        if (one) dropNotes(user, (at, saved) => at === form && own(saved) && (saved.by !== me || done(saved)));
        say(false);
      },
      () => {
        clearTimeout(late);
        say(!noted || pageIsOld);
        failed();
        if (pageIsOld) dropNotes(user, (at, saved) => at === form && saved.by === me);
      }
    );
  }, [ready, user, form, text, apart, me, isPaused]);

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
    finished.current = true;
    const deleted = keepUnsaved(user, form, undefined).catch(() => {});
    // If the phone has not answered yet, leaving does not wait for it.
    if (ready) await deleted;
  }
  return { forget, others, unsaved: text !== undefined && (isPaused || refused) };
}
