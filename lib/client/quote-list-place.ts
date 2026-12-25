"use client";

import {
  createQuoteListPlace,
  parseQuoteListPlace,
  type QuoteListPlace,
} from "@/lib/quote-list-place";
import type { QuoteListFilter } from "@/lib/quote-filter-state";

const STORAGE_KEY = "coti:quotes-list";
const RESET_EVENT = "coti:quotes-list-reset";

function readRaw(): string | null {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function removeRaw(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {}
}

/**
 * Saves the contractor's dashboard list place in `sessionStorage` right before opening a quote.
 * Kept out of the URL so client names/phones in the search box never reach server logs, referrers,
 * browser history, or analytics, and never interfere with `lib/client/back-closes.ts`.
 */
export function saveQuoteListPlace(input: {
  businessId: string;
  quoteId: string;
  allMode: boolean;
  filter: QuoteListFilter;
  query: string;
  wanted: number;
  scrollY: number;
}): void {
  const place = createQuoteListPlace(input);
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(place));
  } catch {}
}

/**
 * Inspects the saved place without consuming it (used by the back link on `/cotizacion/[id]`).
 * If the stored entry is invalid, expired, or belongs to a different business, deletes it right away.
 */
export function peekQuoteListPlace(opts: { businessId: string; quoteId?: string }): QuoteListPlace | null {
  const raw = readRaw();
  if (!raw) return null;
  // First verify ownership/validity regardless of quoteId so another account's data is immediately wiped.
  const owned = parseQuoteListPlace(raw, { businessId: opts.businessId });
  if (!owned) {
    removeRaw();
    return null;
  }
  if (opts.quoteId !== undefined && owned.quoteId !== opts.quoteId) return null;
  return owned;
}

/**
 * Reads and deletes the saved place when the dashboard mounts so later direct visits to a quote
 * or reloads start clean.
 */
export function consumeQuoteListPlace(opts: { businessId: string }): QuoteListPlace | null {
  const raw = readRaw();
  removeRaw();
  return parseQuoteListPlace(raw, opts);
}

/**
 * Clears any saved dashboard list place. When `reset` is true (e.g. tapping "Inicio" in the bar),
 * also notifies a mounted `QuoteFilter` to clear its search/filter and return to the top.
 */
export function clearQuoteListPlace(opts?: { reset?: boolean }): void {
  removeRaw();
  if (opts?.reset && typeof window !== "undefined") {
    window.dispatchEvent(new Event(RESET_EVENT));
  }
}

/** Subscribes to explicit "Inicio" resets while `QuoteFilter` is mounted. */
export function onQuoteListReset(handler: () => void): () => void {
  window.addEventListener(RESET_EVENT, handler);
  return () => window.removeEventListener(RESET_EVENT, handler);
}
