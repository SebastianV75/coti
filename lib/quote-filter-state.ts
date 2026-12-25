import type { QuoteSummary } from "./quote-summary";
import { pageQuotes, type QuotePage } from "./search";
import type { QuoteStatus } from "./types";

export type QuoteListFilter = "all" | QuoteStatus;

export type FetchedQuotes = {
  /** Query key (`${filter}\0${term}`) this fetch belongs to. */
  key: string;
  /** Reference to the server `initialQuotes` snapshot this fetch was made against. */
  snapshot: readonly QuoteSummary[];
  /** Total rows requested for this view when the fetch started. */
  requested: number;
  quotes: QuoteSummary[];
  total: number;
  matchTotal: number;
  counts: Partial<Record<QuoteStatus, number>>;
  hasMore: boolean;
};

export type QuoteFetchError = {
  key: string;
  snapshot: readonly QuoteSummary[];
  requested: number;
  offline: boolean;
  message: string;
};

export type QuoteFetchPlan = {
  key: string;
  filter: QuoteListFilter;
  term: string;
  offset: number;
  count: number;
  /** Fresh rows already on hand for this snapshot to keep before the fetched chunk. */
  prefix: readonly QuoteSummary[];
  requested: number;
  /** True when appending more rows to an already-visible view instead of switching filter/search. */
  isLoadMore: boolean;
};

export type QuoteFilterView = {
  key: string;
  isDefaultView: boolean;
  allLoaded: boolean;
  loadedPool: readonly QuoteSummary[];
  shownQuotes: readonly QuoteSummary[];
  activeTotal: number;
  matchTotal: number;
  counts: Partial<Record<QuoteStatus, number>>;
  hasMore: boolean;
  activeError: QuoteFetchError | null;
  /** Non-null when the current view needs data from `GET /api/quotes`. */
  plan: QuoteFetchPlan | null;
  /** True while switching to a new filter/search (dims the list). */
  isFetching: boolean;
  /** True while loading more rows into the active view (spins the "Ver más" button). */
  isLoadingMore: boolean;
};

export function mergeUniqueQuotes(first: readonly QuoteSummary[], extra: readonly QuoteSummary[]): QuoteSummary[] {
  const seen = new Set(first.map((q) => q.id));
  const merged = [...first];
  for (const q of extra) {
    if (!seen.has(q.id)) {
      seen.add(q.id);
      merged.push(q);
    }
  }
  return merged;
}

/**
 * Pure state derivation for the dashboard quote list (`components/QuoteFilter.tsx`).
 *
 * Every fetched result and error is tagged with `(key, snapshot, requested)` where `snapshot`
 * is the current server `initialQuotes` reference. That guarantees:
 * - small accounts (`initialQuotes.length >= total`) never plan a fetch;
 * - clearing a search or filter immediately restores fresh server counts;
 * - a `router.refresh()` while loading more or while filtered invalidates stale extra rows
 *   and re-fetches against the fresh snapshot without leaving any busy flag stuck;
 * - if reloading extra rows fails after a refresh, page 1 still shows the fresh `initialQuotes`.
 */
export function deriveQuoteFilterView({
  initialQuotes,
  total,
  initialCounts,
  filter,
  term,
  wanted,
  fetched,
  error,
  pageSize,
}: {
  initialQuotes: readonly QuoteSummary[];
  total: number;
  initialCounts: Partial<Record<QuoteStatus, number>>;
  filter: QuoteListFilter;
  term: string;
  wanted: Readonly<Record<string, number>>;
  fetched: FetchedQuotes | null;
  error: QuoteFetchError | null;
  pageSize: number;
}): QuoteFilterView {
  const key = `${filter}\0${term}`;
  const isDefaultView = filter === "all" && !term;
  const allLoaded = initialQuotes.length >= total;

  const targetCount = isDefaultView
    ? Math.min(total, Math.max(initialQuotes.length, wanted[key] ?? initialQuotes.length))
    : (wanted[key] ?? pageSize);

  const freshForKey = !allLoaded && fetched !== null && fetched.key === key && fetched.snapshot === initialQuotes;
  const exactFetched = freshForKey && fetched!.requested === targetCount;
  const activeError =
    !allLoaded &&
    error !== null &&
    error.key === key &&
    error.snapshot === initialQuotes &&
    error.requested === targetCount
      ? error
      : null;

  // Offline fallback pool: only includes extra rows loaded from the current server snapshot.
  const loadedPool =
    fetched !== null && fetched.key === "all\0" && fetched.snapshot === initialQuotes ? fetched.quotes : initialQuotes;

  let plan: QuoteFetchPlan | null = null;
  if (!allLoaded && !activeError && !exactFetched) {
    if (isDefaultView) {
      if (targetCount > initialQuotes.length) {
        const prefix = freshForKey && fetched!.quotes.length < targetCount ? fetched!.quotes : initialQuotes;
        const count = targetCount - prefix.length;
        if (count > 0) {
          plan = {
            key,
            filter: "all",
            term: "",
            offset: prefix.length,
            count,
            prefix,
            requested: targetCount,
            isLoadMore: true,
          };
        }
      }
    } else if (freshForKey && fetched!.quotes.length < targetCount) {
      plan = {
        key,
        filter,
        term,
        offset: fetched!.quotes.length,
        count: targetCount - fetched!.quotes.length,
        prefix: fetched!.quotes,
        requested: targetCount,
        isLoadMore: true,
      };
    } else {
      plan = {
        key,
        filter,
        term,
        offset: 0,
        count: targetCount,
        prefix: [],
        requested: targetCount,
        isLoadMore: false,
      };
    }
  }

  const isLoadingMore = plan !== null && plan.isLoadMore;
  const isFetching = plan !== null && !plan.isLoadMore;

  let shownQuotes: readonly QuoteSummary[];
  let activeTotal: number;
  let matchTotal: number;
  let counts: Partial<Record<QuoteStatus, number>>;
  let hasMore: boolean;

  if (allLoaded) {
    const local: QuotePage = pageQuotes(initialQuotes, {
      status: filter,
      q: term,
      offset: 0,
      limit: initialQuotes.length || 1,
    });
    shownQuotes = local.quotes;
    activeTotal = local.total;
    matchTotal = local.matchTotal;
    counts = local.counts;
    hasMore = false;
  } else if (activeError && !isDefaultView) {
    const local: QuotePage = pageQuotes(loadedPool, {
      status: filter,
      q: term,
      offset: 0,
      limit: loadedPool.length || 1,
    });
    shownQuotes = local.quotes;
    activeTotal = local.total;
    matchTotal = term ? local.matchTotal : total;
    counts = term ? local.counts : initialCounts;
    hasMore = false;
  } else if (isDefaultView) {
    if (freshForKey) {
      shownQuotes = fetched!.quotes;
      activeTotal = fetched!.total;
      matchTotal = fetched!.matchTotal;
      counts = fetched!.counts;
      hasMore = shownQuotes.length < activeTotal;
    } else {
      // Fresh server page 1 is always shown (never stale rows from a previous snapshot), even if extra reload failed.
      shownQuotes = initialQuotes;
      activeTotal = total;
      matchTotal = total;
      counts = initialCounts;
      hasMore = initialQuotes.length < total;
    }
  } else if (freshForKey) {
    shownQuotes = fetched!.quotes;
    activeTotal = fetched!.total;
    matchTotal = fetched!.matchTotal;
    counts = fetched!.counts;
    hasMore = fetched!.hasMore;
  } else {
    // Switching filter/search: keep current snapshot's rows visible (dimmed) until the new response arrives.
    const sameSnapshot = fetched !== null && fetched.snapshot === initialQuotes;
    shownQuotes = sameSnapshot ? fetched!.quotes : initialQuotes;
    activeTotal = sameSnapshot ? fetched!.total : total;
    matchTotal = term ? (sameSnapshot ? fetched!.matchTotal : total) : total;
    counts = term ? (sameSnapshot ? fetched!.counts : initialCounts) : initialCounts;
    hasMore = false;
  }

  return {
    key,
    isDefaultView,
    allLoaded,
    loadedPool,
    shownQuotes,
    activeTotal,
    matchTotal,
    counts,
    hasMore,
    activeError: isDefaultView ? null : activeError,
    plan,
    isFetching,
    isLoadingMore,
  };
}
