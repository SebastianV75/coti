import { useEffect, useEffectEvent, useRef, useState } from "react";
import { change, erase, readAll, write } from "@/lib/client/local-db";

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

/** What this user has waiting, by the name of its form. The newest goes first. */
export const readUnsaved = async (user: string) => new Map([...(await readSaved(user))].map(([form, { text }]) => [form, text]));

async function readSaved(user: string): Promise<Map<string, Saved>> {
  const limit = Date.now() - DAYS * 24 * 3600 * 1000;
  const mine: [form: string, saved: Saved][] = [];
  const old: string[] = [];
  for (const [key, value] of await readAll(PREFIX)) {
    const { savedAt, shape, text, by } = (value ?? {}) as Partial<Saved>;
    if (!savedAt || savedAt < limit || shape !== SHAPE || typeof text !== "string") old.push(key);
    else if (key.startsWith(`${user}/`)) mine.push([key.slice(user.length + 1), { savedAt, shape, text, by }]);
  }
  if (old.length) void write(old.map((key) => [PREFIX + key, undefined])).catch(() => {});
  return new Map(mine.sort(([, a], [, b]) => b.savedAt - a.savedAt));
}

/** Keeps the text of a form, or deletes it with `undefined`. */
export async function keepUnsaved(user: string, form: string, text: string | undefined): Promise<void> {
  if (paused && text !== undefined) return;
  await write([[`${PREFIX}${user}/${form}`, text === undefined ? undefined : toKeep(text)]]);
}
const toKeep = (text: string, by?: string): Saved => ({ savedAt: Date.now(), shape: SHAPE, text, ...(by && { by }) });

/**
 * The same for a form that can have several left. It only takes the place of the ones that are `own`; if another one is
 * where it would go, it goes apart.
 */
async function keepApart(user: string, form: string, text: string | undefined, by: string, own: (saved: Saved) => boolean): Promise<void> {
  if (paused && text !== undefined) return;
  await change(`${PREFIX}${user}/${form}`, (all) => {
    const saved = all.filter(([place]) => isOne(place));
    const mine = saved.filter(([, value]) => value && own(value as Saved)).map(([place]) => place);
    const place = mine[0] ?? (saved.some(([at]) => at === "") ? APART + crypto.randomUUID() : "");
    return [...mine.map((at): [string, undefined] => [at, undefined]), ...(text === undefined ? [] : [[place, toKeep(text, by)] as [string, Saved]])];
  });
}
/** Whether a key, without the name of the form, is one of its places and not another form whose name begins the same. */
const isOne = (place: string) => place === "" || place.startsWith(APART);

/** Deletes `text` once it is saved, and nothing else that is written in that form. */
export function forgetSaved(user: string, form: string, text: string): Promise<void> {
  return change(`${PREFIX}${user}/${form}`, (all) =>
    all.filter(([place, value]) => isOne(place) && (value as Saved | null)?.text === text).map(([place]) => [place, undefined])
  );
}

/** Deletes everything this user has waiting. Until `resumeUnsaved`, this page keeps nothing else. */
export async function eraseUnsaved(user: string): Promise<void> {
  paused = true;
  await erase([`${PREFIX}${user}/`]);
}
/** The session did not close after all. */
export const resumeUnsaved = () => void (paused = false);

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
 * looked for again when `turn` changes, and if the form is empty `recover` gets the newest.
 */
export function useUnsaved<T>(
  user: string,
  form: string,
  current: T | undefined,
  valid: (saved: unknown) => saved is T,
  recover: (saved: T) => void,
  several?: { apart: true; turn: unknown }
): { forget: () => Promise<void>; others: number } {
  const [ready, setReady] = useState(false);
  const [others, setOthers] = useState(0);
  const { apart = false, turn } = several ?? {};
  const [me] = useState(() => crypto.randomUUID());
  /** What `recover` got the last time, as the phone had it. */
  const shown = useRef<string | undefined>(undefined);
  /** What the phone has. Null if it could not be saved: the next change tries again. */
  const kept = useRef<string | undefined | null>(undefined);
  const finished = useRef(false);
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
      if (!key.startsWith(form) || !isOne(key.slice(form.length)) || by === me || saved === shown.current) continue;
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
    if (!ready || finished.current || text === kept.current) return;
    kept.current = text;
    const was = shown.current;
    const own = (saved: Saved) => saved.by === me || saved.text === text || saved.text === was;
    (apart ? keepApart(user, form, text, me, own) : keepUnsaved(user, form, text)).then(
      () => {
        // From here on, the same text is another tab's.
        if (shown.current === was) shown.current = undefined;
      },
      () => {
        if (kept.current === text) kept.current = null;
      }
    );
  }, [ready, user, form, text, apart, me]);

  // After the one that saves: what was just thrown away is no longer there when it reads.
  useEffect(() => {
    let active = true;
    readSaved(user).then(
      (all) => {
        if (active) onRead(all);
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [user, form, turn]);

  async function forget() {
    finished.current = true;
    const deleted = keepUnsaved(user, form, undefined).catch(() => {});
    // If the phone has not answered yet, leaving does not wait for it.
    if (ready) await deleted;
  }
  return { forget, others };
}
