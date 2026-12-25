import type { QuoteSummary } from "./quote-summary";
import { pageQuotes, type QuoteFilterBucket, type QuoteFilterCounts, type QuoteListFilter, type QuotePage } from "./search";

export type { QuoteFilterBucket, QuoteFilterCounts, QuoteListFilter };

/** Singular/plural summary shown in the offline local-fallback banner. */
export function offlineFallbackDetail(shownCount: number, poolCount: number): string {
  if (shownCount === 1) {
    return `Solo se muestra 1 coincidencia entre las ${poolCount} cotizaciones ya cargadas; puede haber más.`;
  }
  if (shownCount > 1) {
    return `Solo se muestran ${shownCount} coincidencias entre las ${poolCount} cotizaciones ya cargadas; puede haber más.`;
  }
  return `No hay coincidencias entre las ${poolCount} cotizaciones ya cargadas; puede haber más cuando vuelva la señal.`;
}

export type PagedBatch<T, M = undefined> = {
  /** View identifier (`"today"` in TodayList, `${filter}\0${term}` in QuoteFilter). */
  key: string;
  /** Server page-1 snapshot reference (`initialQuotes` or `items`) this fetch was made against. */
  snapshot: readonly T[];
  /** Requested target count that produced this batch. */
  wanted: number;
  /** Server offset right after the last fetched chunk (avoids re-fetching shifted duplicates). */
  nextOffset: number;
  items: T[];
  total: number;
  hasMore: boolean;
  meta: M;
};

export type PagedError = {
  key: string;
  snapshot: readonly unknown[];
  wanted: number;
  retry: number;
  offline: boolean;
  message: string;
};

export type PagedPlan<T> = {
  key: string;
  offset: number;
  count: number;
  /** Fresh rows already on hand for this snapshot to keep before the fetched chunk. */
  prefix: readonly T[];
  wanted: number;
  /** True when appending to or refreshing the active view (never dims the list). */
  isLoadMore: boolean;
  /** True only when switching to a view that has never been loaded yet (dims previous rows). */
  isSwitching: boolean;
};

export type PagedView<T> = {
  allLoaded: boolean;
  sameKey: boolean;
  fresh: boolean;
  shownItems: readonly T[];
  activeTotal: number;
  hasMore: boolean;
  activeError: PagedError | null;
  /** True only when a non-default view failed before ever loading any rows. */
  showOfflineFallback: boolean;
  plan: PagedPlan<T> | null;
  /** True while switching to a new filter/search (dims the list). */
  isFetching: boolean;
  /** True while loading more rows into the active view (spins the "Ver más" button). */
  isLoadingMore: boolean;
};

export function mergeUniqueById<T>(first: readonly T[], extra: readonly T[], idOf: (item: T) => string): T[] {
  const seen = new Set(first.map(idOf));
  const merged = [...first];
  for (const item of extra) {
    const id = idOf(item);
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(item);
    }
  }
  return merged;
}

export function mergeUniqueQuotes(first: readonly QuoteSummary[], extra: readonly QuoteSummary[]): QuoteSummary[] {
  return mergeUniqueById(first, extra, (q) => q.id);
}

/**
 * Shared pure state machine for both paginated dashboard lists (`QuoteFilter` and `TodayList`).
 *
 * Invariants:
 * - Small accounts (`initialItems.length >= initialTotal` with no more rows) never plan a fetch.
 * - While reloading the same view (default or filtered), visible rows never shrink and never show another status:
 *   default views show fresh page 1 merged with previous extra rows (deduplicated); filtered views keep their rows.
 * - If reloading or "Ver más" fails on a view that already has rows, those rows stay visible (with fresh page 1
 *   on default views) and retrying always works; the offline local-fallback banner only appears if the view never loaded.
 * - The authoritative total is the latest API response's `total` for the current snapshot, never clipped to a stale
 *   SSR total, so clicking a visible "Ver N más" button always schedules a request.
 * - An error never retries on its own until `wanted`, `retry`, `key` or `initialItems` changes.
 */
export function derivePagedList<T, M = undefined>({
  key,
  isDefault,
  initialItems,
  initialTotal,
  wanted,
  retry,
  batch,
  error,
  pageSize,
  idOf,
  localOffset,
}: {
  key: string;
  isDefault: boolean;
  initialItems: readonly T[];
  initialTotal: number;
  wanted: number;
  retry: number;
  batch: PagedBatch<T, M> | null;
  error: PagedError | null;
  pageSize: number;
  idOf: (item: T) => string;
  /** Optional offset clamp for TodayList when rows were postponed locally before refresh arrived. */
  localOffset?: number;
}): PagedView<T> {
  const sameKey = batch !== null && batch.key === key;
  const fresh = sameKey && batch!.snapshot === initialItems;
  const allLoaded = initialItems.length >= initialTotal && !(fresh && batch!.hasMore);

  const activeError =
    !allLoaded &&
    error !== null &&
    error.key === key &&
    error.snapshot === initialItems &&
    error.wanted === wanted &&
    error.retry === retry
      ? error
      : null;

  let plan: PagedPlan<T> | null = null;
  if (!allLoaded && !activeError) {
    if (fresh) {
      if (wanted > batch!.wanted && (batch!.hasMore || batch!.items.length < batch!.total)) {
        const offset = localOffset !== undefined ? Math.min(localOffset, batch!.nextOffset) : batch!.nextOffset;
        plan = {
          key,
          offset,
          count: Math.max(pageSize, wanted - batch!.items.length),
          prefix: batch!.items,
          wanted,
          isLoadMore: true,
          isSwitching: false,
        };
      }
    } else if (isDefault) {
      if (wanted > initialItems.length) {
        const offset = localOffset !== undefined && !sameKey ? Math.min(localOffset, initialItems.length) : initialItems.length;
        plan = {
          key,
          offset,
          count: Math.max(pageSize, wanted - offset),
          prefix: initialItems,
          wanted,
          isLoadMore: true,
          isSwitching: false,
        };
      }
    } else {
      plan = {
        key,
        offset: 0,
        count: Math.max(pageSize, wanted),
        prefix: [],
        wanted,
        isLoadMore: false,
        isSwitching: !sameKey,
      };
    }
  }

  let shownItems: readonly T[];
  let activeTotal: number;
  let hasMore: boolean;
  let showOfflineFallback = false;

  if (isDefault) {
    if (fresh) {
      shownItems = batch!.items;
      activeTotal = batch!.total;
      hasMore = batch!.hasMore;
    } else if (sameKey && !allLoaded) {
      shownItems = mergeUniqueById(initialItems, batch!.items, idOf);
      activeTotal = initialTotal;
      hasMore = shownItems.length < initialTotal;
    } else {
      shownItems = initialItems;
      activeTotal = initialTotal;
      hasMore = initialItems.length < initialTotal;
    }
  } else if (sameKey) {
    shownItems = batch!.items;
    activeTotal = batch!.total;
    hasMore = batch!.hasMore;
  } else if (activeError) {
    shownItems = [];
    activeTotal = 0;
    hasMore = false;
    showOfflineFallback = true;
  } else {
    // Switching to another filter/search: keep previous rows visible (dimmed) until the new response arrives.
    const sameSnapshot = batch !== null && batch.snapshot === initialItems;
    shownItems = sameSnapshot ? batch!.items : initialItems;
    activeTotal = sameSnapshot ? batch!.total : initialTotal;
    hasMore = false;
  }

  return {
    allLoaded,
    sameKey,
    fresh,
    shownItems,
    activeTotal,
    hasMore,
    activeError,
    showOfflineFallback,
    plan,
    isFetching: plan !== null && plan.isSwitching,
    isLoadingMore: plan !== null && plan.isLoadMore,
  };
}

export type QuoteBatchMeta = {
  matchTotal: number;
  counts: QuoteFilterCounts;
};

export type FetchedQuotes = PagedBatch<QuoteSummary, QuoteBatchMeta>;

export type QuoteFetchPlan = PagedPlan<QuoteSummary> & {
  filter: QuoteListFilter;
  term: string;
};

export type QuoteFilterView = {
  key: string;
  isDefaultView: boolean;
  allLoaded: boolean;
  loadedPool: readonly QuoteSummary[];
  shownQuotes: readonly QuoteSummary[];
  activeTotal: number;
  matchTotal: number;
  counts: QuoteFilterCounts;
  hasMore: boolean;
  /** Non-null only when a filter/search failed on its first load (shows local-fallback offline banner). */
  activeError: PagedError | null;
  plan: QuoteFetchPlan | null;
  isFetching: boolean;
  isLoadingMore: boolean;
};

/**
 * Dashboard quote list derivation built on `derivePagedList`.
 */
export function deriveQuoteFilterView({
  initialQuotes,
  total,
  initialCounts,
  filter,
  term,
  wanted,
  retry = 0,
  fetched,
  error,
  pageSize,
}: {
  initialQuotes: readonly QuoteSummary[];
  total: number;
  initialCounts: QuoteFilterCounts;
  filter: QuoteListFilter;
  term: string;
  wanted: Readonly<Record<string, number>>;
  retry?: number;
  fetched: FetchedQuotes | null;
  error: PagedError | null;
  pageSize: number;
}): QuoteFilterView {
  const key = `${filter}\0${term}`;
  const isDefaultView = filter === "all" && !term;
  const viewWanted = wanted[key] ?? (isDefaultView ? initialQuotes.length : pageSize);

  const paged = derivePagedList<QuoteSummary, QuoteBatchMeta>({
    key,
    isDefault: isDefaultView,
    initialItems: initialQuotes,
    initialTotal: total,
    wanted: viewWanted,
    retry,
    batch: fetched,
    error,
    pageSize,
    idOf: (q) => q.id,
  });

  // Offline fallback pool: only includes extra rows loaded from the current server snapshot.
  const loadedPool =
    fetched !== null && fetched.key === "all\0" && fetched.snapshot === initialQuotes ? fetched.items : initialQuotes;

  let shownQuotes = paged.shownItems;
  let activeTotal = paged.activeTotal;
  let matchTotal: number;
  let counts: QuoteFilterCounts;
  let hasMore = paged.hasMore;

  if (paged.allLoaded) {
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
  } else if (paged.showOfflineFallback) {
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
    matchTotal = paged.fresh ? fetched!.meta.matchTotal : total;
    counts = paged.fresh ? fetched!.meta.counts : initialCounts;
  } else if (paged.sameKey) {
    matchTotal = fetched!.meta.matchTotal;
    counts = fetched!.meta.counts;
  } else {
    const sameSnapshot = fetched !== null && fetched.snapshot === initialQuotes;
    matchTotal = term ? (sameSnapshot ? fetched!.meta.matchTotal : total) : total;
    counts = term ? (sameSnapshot ? fetched!.meta.counts : initialCounts) : initialCounts;
  }

  return {
    key,
    isDefaultView,
    allLoaded: paged.allLoaded,
    loadedPool,
    shownQuotes,
    activeTotal,
    matchTotal,
    counts,
    hasMore,
    activeError: paged.showOfflineFallback ? paged.activeError : null,
    plan: paged.plan ? { ...paged.plan, filter, term } : null,
    isFetching: paged.isFetching,
    isLoadingMore: paged.isLoadingMore,
  };
}
