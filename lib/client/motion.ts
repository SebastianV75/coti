/**
 * What the animations made with `element.animate` share. The CSS ones live in
 * app/globals.css, with the same curves.
 */
export const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

/** The CSS already respects this preference; `element.animate` does not, so it is queried here. */
export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A short buzz after an important change (Android; iPhone has no vibration API). It is never the only
 * signal: the screen always says what changed. Off with reduced motion.
 */
export function buzz() {
  if (!reducedMotion()) navigator.vibrate?.(12);
}

/** The tabs of the top bar, in their left-to-right order. */
export const TABS = ["/", "/precios", "/negocio", "/ayuda"];

/** 1: the page enters from the right (deeper, or a tab to the right). -1: the opposite. */
export function direction(from: string, to: string): 1 | -1 {
  const tab = (route: string) => TABS.indexOf(route);
  const [i, j] = [tab(from), tab(to)];
  if (i >= 0 && j >= 0) return j > i ? 1 : -1;
  return j >= 0 ? -1 : 1;
}

/** A row of components/AnimatedList.tsx: `isNew` if it arrived after the page was opened, `leaving` while it is closing. */
export type View<T> = { key: string; item: T; isNew: boolean; leaving: boolean };

/** The current items, with those that were just removed still in place. */
export function mix<T>(before: View<T>[], items: T[], getKey: (item: T) => string): View<T>[] {
  const previousByKey = new Map(before.map((v) => [v.key, v]));
  const views = items.map((item) => {
    const key = getKey(item);
    return { key, item, isNew: previousByKey.get(key)?.isNew ?? true, leaving: false };
  });
  const currentKeys = new Set(views.map((v) => v.key));
  before.forEach((v, i) => {
    if (currentKeys.has(v.key)) return;
    const place = i === 0 ? 0 : views.findIndex((x) => x.key === before[i - 1].key) + 1;
    views.splice(place, 0, { ...v, leaving: true });
  });
  return views;
}

/** How long a dialog takes to close (components/ui/alert-dialog.tsx). */
export const DIALOG_CLOSE_MS = 150;
