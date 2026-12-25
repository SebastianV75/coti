import type { QuoteListFilter } from "./quote-filter-state";
import { STATUS_LABEL } from "./types";

/** Bump when the stored shape changes so older entries are ignored cleanly. */
export const QUOTE_LIST_PLACE_VERSION = 1;

/** Maximum age of a saved dashboard list place within a tab session. */
export const QUOTE_LIST_PLACE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type QuoteListPlace = {
  v: typeof QUOTE_LIST_PLACE_VERSION;
  /** Owning business id: another account on the same phone never sees this state. */
  businessId: string;
  /** Quote id opened from the list: a direct link to another quote ignores this entry. */
  quoteId: string;
  /** Whether the contractor was viewing `/?todas=1`. */
  allMode: boolean;
  /** Active status filter (`"all"` or a `QuoteStatus`). */
  filter: QuoteListFilter;
  /** Raw search box text (kept client-side only; never placed in URLs, logs, or analytics). */
  query: string;
  /** Requested count for the active view when expanded with "Ver más", or 0 otherwise. */
  wanted: number;
  /** Vertical scroll offset when leaving the dashboard. */
  scrollY: number;
  /** Timestamp when saved (ms since epoch). */
  savedAt: number;
};

export function isValidFilter(value: unknown): value is QuoteListFilter {
  return value === "all" || (typeof value === "string" && Object.prototype.hasOwnProperty.call(STATUS_LABEL, value));
}

export function createQuoteListPlace(input: {
  businessId: string;
  quoteId: string;
  allMode: boolean;
  filter: QuoteListFilter;
  query: string;
  wanted: number;
  scrollY: number;
  nowMs?: number;
}): QuoteListPlace {
  return {
    v: QUOTE_LIST_PLACE_VERSION,
    businessId: input.businessId,
    quoteId: input.quoteId,
    allMode: Boolean(input.allMode),
    filter: isValidFilter(input.filter) ? input.filter : "all",
    query: typeof input.query === "string" ? input.query.slice(0, 200) : "",
    wanted: Number.isFinite(input.wanted) && input.wanted > 0 ? Math.floor(input.wanted) : 0,
    scrollY: Number.isFinite(input.scrollY) && input.scrollY > 0 ? Math.round(input.scrollY) : 0,
    savedAt: input.nowMs ?? Date.now(),
  };
}

/**
 * Parses and validates a serialized `QuoteListPlace`.
 * Returns `null` if malformed, expired, or belonging to another business.
 * When `quoteId` is provided, also requires that this entry was saved when opening that exact quote.
 */
export function parseQuoteListPlace(
  raw: string | null | undefined,
  opts: { businessId: string; quoteId?: string; nowMs?: number }
): QuoteListPlace | null {
  if (!raw || !opts.businessId) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const p = parsed as Record<string, unknown>;
  if (p.v !== QUOTE_LIST_PLACE_VERSION) return null;
  if (typeof p.businessId !== "string" || p.businessId !== opts.businessId) return null;
  if (typeof p.quoteId !== "string" || !p.quoteId) return null;
  if (opts.quoteId !== undefined && p.quoteId !== opts.quoteId) return null;
  if (typeof p.allMode !== "boolean") return null;
  if (!isValidFilter(p.filter)) return null;
  if (typeof p.query !== "string") return null;
  if (typeof p.wanted !== "number" || !Number.isFinite(p.wanted) || p.wanted < 0) return null;
  if (typeof p.scrollY !== "number" || !Number.isFinite(p.scrollY) || p.scrollY < 0) return null;
  if (typeof p.savedAt !== "number" || !Number.isFinite(p.savedAt)) return null;
  const now = opts.nowMs ?? Date.now();
  if (now - p.savedAt > QUOTE_LIST_PLACE_MAX_AGE_MS || p.savedAt - now > 60_000) return null;

  return {
    v: QUOTE_LIST_PLACE_VERSION,
    businessId: p.businessId,
    quoteId: p.quoteId,
    allMode: p.allMode,
    filter: p.filter,
    query: p.query.slice(0, 200),
    wanted: Math.floor(p.wanted),
    scrollY: Math.round(p.scrollY),
    savedAt: p.savedAt,
  };
}

/** Dashboard href to return to for a saved place, or `"/"` when none applies. */
export function returnHrefForPlace(place: QuoteListPlace | null): string {
  return place?.allMode ? "/?todas=1" : "/";
}

/**
 * Turns a saved place into initial `QuoteFilter` state.
 * Clears `query` if the account no longer shows the search box, and keys `wanted` by `${filter}\0${term}`
 * so `deriveQuoteFilterView` picks up the expanded count immediately.
 */
export function restoreFilterState(
  place: QuoteListPlace,
  opts: { searchBox: boolean }
): {
  filter: QuoteListFilter;
  query: string;
  wanted: Record<string, number>;
  scrollY: number;
} {
  const query = opts.searchBox ? place.query : "";
  const term = query.trim();
  const key = `${place.filter}\0${term}`;
  const wanted: Record<string, number> = place.wanted > 0 ? { [key]: place.wanted } : {};
  return {
    filter: place.filter,
    query,
    wanted,
    scrollY: place.scrollY,
  };
}

/** Extracts the quote id from an internal `/cotizacion/<id>` href, or `null` for any other URL. */
export function quoteIdFromHref(href: string, origin = "http://localhost"): string | null {
  try {
    const url = new URL(href, origin);
    if (url.origin !== origin) return null;
    const match = /^\/cotizacion\/([^/]+)$/.exec(url.pathname);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}
