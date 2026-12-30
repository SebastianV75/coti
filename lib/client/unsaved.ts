import { useEffect, useEffectEvent, useRef, useState } from "react";
import { erase, readAll, removeIf, write } from "@/lib/client/local-db";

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

type Saved = { savedAt: number; shape: number; text: string };

/** After deleting it to sign out, what is still on screen is not kept again. */
let paused = false;

/** What this user has waiting, by the name of its form. */
export async function readUnsaved(user: string): Promise<Map<string, string>> {
  const limit = Date.now() - DAYS * 24 * 3600 * 1000;
  const mine = new Map<string, string>();
  const old: string[] = [];
  for (const [key, value] of await readAll(PREFIX)) {
    const { savedAt, shape, text } = (value ?? {}) as Partial<Saved>;
    if (!savedAt || savedAt < limit || shape !== SHAPE || typeof text !== "string") old.push(key);
    else if (key.startsWith(`${user}/`)) mine.set(key.slice(user.length + 1), text);
  }
  if (old.length) void write(old.map((key) => [PREFIX + key, undefined])).catch(() => {});
  return mine;
}

/** Keeps the text of a form, or deletes it with `undefined`. */
export async function keepUnsaved(user: string, form: string, text: string | undefined): Promise<void> {
  if (paused && text !== undefined) return;
  const saved: Saved | undefined = text === undefined ? undefined : { savedAt: Date.now(), shape: SHAPE, text };
  await write([[`${PREFIX}${user}/${form}`, saved]]);
}

/** Deletes `text` once it is saved, unless something else was written in that form meanwhile. */
export function forgetSaved(user: string, form: string, text: string): Promise<void> {
  return removeIf(`${PREFIX}${user}/${form}`, (value) => (value as Saved | undefined)?.text === text);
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
 * saved, the form works the same without this. Returns how to delete it before leaving the page for good.
 */
export function useUnsaved<T>(
  user: string,
  form: string,
  current: T | undefined,
  valid: (saved: unknown) => saved is T,
  recover: (saved: T) => void
): () => Promise<void> {
  const [ready, setReady] = useState(false);
  /** What the phone has. Null if it could not be saved: the next change tries again. */
  const kept = useRef<string | undefined | null>(undefined);
  const finished = useRef(false);
  const text = current === undefined ? undefined : JSON.stringify(current);
  const onRead = useEffectEvent((saved: string | undefined) => {
    kept.current = saved;
    const left = saved === undefined ? null : parseUnsaved(saved, valid);
    if (left) recover(left);
    setReady(true);
  });

  useEffect(() => {
    let active = true;
    readUnsaved(user).then(
      (mine) => {
        if (active) onRead(mine.get(form));
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [user, form]);

  useEffect(() => {
    if (!ready || finished.current || text === kept.current) return;
    kept.current = text;
    keepUnsaved(user, form, text).catch(() => {
      if (kept.current === text) kept.current = null;
    });
  }, [ready, user, form, text]);

  return async () => {
    finished.current = true;
    const deleted = keepUnsaved(user, form, undefined).catch(() => {});
    // If the phone has not answered yet, leaving does not wait for it.
    if (ready) await deleted;
  };
}
