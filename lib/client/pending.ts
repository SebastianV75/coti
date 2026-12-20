import { useSyncExternalStore } from "react";

/** How long a page can take before its skeleton shows: one that was already ready must not flicker. */
export const SKELETON_DELAY_MS = 150;

/** The page that was tapped and has not arrived. components/AppLink.tsx writes it; components/ScreenSkeleton.tsx draws it. */
let current: { path: string; since: number } | null = null;
const listeners = new Set<() => void>();

function set(next: typeof current) {
  current = next;
  listeners.forEach((notify) => notify());
}

/** Marks the page of `href` as on its way. Returns how to unmark it, without touching a later tap. */
export function markPending(href: string): () => void {
  const mine = { path: href.split(/[?#]/)[0], since: performance.now() };
  set(mine);
  return () => {
    if (current === mine) set(null);
  };
}

/** Whether the skeleton of `path` got to be seen. */
export const skeletonWasSeen = (path: string) =>
  current?.path === path && performance.now() - current.since > SKELETON_DELAY_MS;

export function usePendingPath(): string | null {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => current?.path ?? null,
    () => null
  );
}
