/** How long a prefetched or just-viewed page is reused. These are the `staleTimes` of next.config.ts. */
export const PREFETCH_TTL_S = 60;

/** The top bar leaves here how to prefetch the sections again (components/Navigation.tsx). */
export const prefetch: { renew: (() => void) | null } = { renew: null };

/**
 * Requests a page in advance. Without a network it is not attempted: Next remembers the failure and, when the
 * signal returns, that link would reload the whole app. "full" brings the page with its data: since Next 16 the
 * default brings only its title, and the tap would wait for the network.
 */
export function request(router: { prefetch: (href: string, options: { kind: "full" }) => void }, href: string): void {
  if (navigator.onLine) router.prefetch(href, { kind: "full" });
}

/** Runs `fn` when the browser finishes painting (Safari has no requestIdleCallback). Returns how to cancel it. */
export function timingFree(fn: () => void): () => void {
  if ("requestIdleCallback" in window) {
    const id = window.requestIdleCallback(fn, { timeout: 1500 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 300);
  return () => clearTimeout(id);
}

/** The person asked to use less data: nothing they have not tapped is downloaded. */
export const saveData = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
