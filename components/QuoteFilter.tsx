"use client";

import * as React from "react";
import { BanknoteIcon, ChevronRightIcon, EyeIcon, EyeOffIcon, SearchIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import AppLink from "@/components/AppLink";
import BusyLabel from "@/components/BusyLabel";
import StatusBadge from "@/components/StatusBadge";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { MarkPaidButton, ReminderButton } from "@/components/QuoteShortcuts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TRADE_LABEL } from "@/lib/catalog";
import { normalizePhone } from "@/lib/client-details";
import { apiError } from "@/lib/client/api-error";
import { money2, shortDate } from "@/lib/format";
import { balanceOf, jobTotal } from "@/lib/job-progress";
import type { QuoteSummary } from "@/lib/quote-summary";
import { openedSinceSent, viewsText } from "@/lib/quote-views";
import { pageQuotes, type QuotePage } from "@/lib/search";
import type { QuoteStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filter = "all" | QuoteStatus;

/* Filter order: the path of a quote, with "Perdida" at the end. */
const ORDER: QuoteStatus[] = ["draft", "sent", "accepted", "deposit_paid", "finished", "closed", "lost"];

/** With more rows than this, the list no longer fits on a phone screen and the search box appears. */
export const SEARCH_FROM = 5;

/** Rows fetched per "Ver más" tap when browsing or searching a large history. */
const PAGE_SIZE = 50;

/** Max rows per API call when refreshing an expanded list. */
const MAX_CHUNK = 100;

/** Debounce for remote search requests so rapid typing does not flood the server. */
const SEARCH_DEBOUNCE_MS = 80;

/** Desktop columns of the list: client, total, status, date, shortcuts and the arrow. */
const COLUMNS = "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_200px_80px_96px_20px]";

type RemoteResult = {
  /** Query key (`${filter}\0${term}`) this result belongs to. */
  key: string;
  quotes: QuoteSummary[];
  total: number;
  matchTotal: number;
  counts: Partial<Record<QuoteStatus, number>>;
  hasMore: boolean;
};

type FetchError = {
  key: string;
  offline: boolean;
  message: string;
};

async function fetchQuotesRange(
  opts: { filter: Filter; term: string; offset: number; count: number },
  signal?: AbortSignal
): Promise<QuotePage> {
  const quotes: QuoteSummary[] = [];
  let last: QuotePage | null = null;
  let pos = opts.offset;
  let left = opts.count;

  while (left > 0) {
    const limit = Math.min(left, MAX_CHUNK);
    const params = new URLSearchParams({ limit: String(limit), offset: String(pos) });
    if (opts.filter !== "all") params.set("status", opts.filter);
    if (opts.term) params.set("q", opts.term);
    const res = await fetch(`/api/quotes?${params.toString()}`, { signal });
    if (!res.ok) {
      const err = new Error(await apiError(res, "No se pudieron consultar todas tus cotizaciones."));
      (err as { isHttp?: boolean }).isHttp = true;
      throw err;
    }
    const data = (await res.json()) as QuotePage;
    last = data;
    quotes.push(...data.quotes);
    if (!data.hasMore || data.quotes.length < limit) break;
    pos += data.quotes.length;
    left -= data.quotes.length;
  }

  return last ? { ...last, quotes } : { quotes: [], total: 0, matchTotal: 0, counts: {}, allCounts: {}, hasMore: false };
}

function mergeUnique(first: readonly QuoteSummary[], extra: readonly QuoteSummary[]): QuoteSummary[] {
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
 * Filterable, searchable, paginated list of quotes on the dashboard.
 * When every quote fits in the initial page (`initialQuotes.length >= total`), filtering and
 * searching stay synchronous in memory with zero requests. With hundreds or thousands of quotes,
 * status filters, search and "Ver más" query `GET /api/quotes` across the full history while
 * keeping the page small and fast — and falling back to filtering the already-loaded rows offline.
 */
export default function QuoteFilter({
  initialQuotes,
  total,
  initialCounts,
  allMode = false,
  nowMs,
}: {
  initialQuotes: QuoteSummary[];
  total: number;
  initialCounts: Partial<Record<QuoteStatus, number>>;
  /** True on /?todas=1: offers "Ver más" directly instead of linking back to /?todas=1. */
  allMode?: boolean;
  /** Server render timestamp so relative "abrió" dates hydrate without mismatch. */
  nowMs: number;
}) {
  const [filter, setFilter] = React.useState<Filter>("all");
  const [query, setQuery] = React.useState("");
  // Rows already loaded in the default unfiltered view (initialQuotes + any "Ver 50 más" pages), used for offline fallback.
  const [defaultExtra, setDefaultExtra] = React.useState<QuoteSummary[]>([]);
  // Active server result for the current (filter, term) view, or null when using initialQuotes directly.
  const [remote, setRemote] = React.useState<RemoteResult | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<FetchError | null>(null);
  const [retryCount, setRetryCount] = React.useState(0);

  // One shared abort controller, request counter and per-view expanded count so filter/search/refresh
  // cancel stale "Ver más" calls and preserve how many rows were open after router.refresh().
  const abortRef = React.useRef<AbortController | null>(null);
  const reqIdRef = React.useRef(0);
  const wantedRef = React.useRef<Record<string, number>>({});
  const prevInitialRef = React.useRef(initialQuotes);

  const searchBox = total > SEARCH_FROM;
  const term = searchBox ? query.trim() : "";
  const allLoaded = initialQuotes.length >= total;
  const queryKey = `${filter}\0${term}`;
  const isDefaultView = filter === "all" && !term;

  const loadedPool = React.useMemo(
    () => (defaultExtra.length ? mergeUnique(initialQuotes, defaultExtra) : initialQuotes),
    [initialQuotes, defaultExtra]
  );

  // Local filtering: used directly for small accounts (allLoaded), and as an offline fallback for large ones.
  const localPage = React.useMemo(
    () =>
      allLoaded || (error !== null && error.key === queryKey)
        ? pageQuotes(allLoaded ? initialQuotes : loadedPool, {
            status: filter,
            q: term,
            offset: 0,
            limit: (allLoaded ? initialQuotes.length : loadedPool.length) || 1,
          })
        : null,
    [allLoaded, error, queryKey, initialQuotes, loadedPool, filter, term]
  );

  // Sync remote data whenever filter/search changes, a retry is requested, or router.refresh() updates initialQuotes.
  React.useEffect(() => {
    const serverChanged = prevInitialRef.current !== initialQuotes;
    prevInitialRef.current = initialQuotes;

    if (allLoaded) return;

    const targetCount = wantedRef.current[queryKey] ?? (isDefaultView ? initialQuotes.length : PAGE_SIZE);

    // Default unfiltered view: only fetch if the user expanded past initialQuotes and the server snapshot refreshed.
    if (isDefaultView) {
      if (!serverChanged) {
        // Switching back to the default view cancels any in-flight filter/search/loadMore request.
        abortRef.current?.abort();
        reqIdRef.current++;
        return;
      }
      const needed = Math.min(targetCount, total) - initialQuotes.length;
      if (needed <= 0) {
        abortRef.current?.abort();
        reqIdRef.current++;
        return;
      }
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const id = ++reqIdRef.current;

      void fetchQuotesRange({ filter: "all", term: "", offset: initialQuotes.length, count: needed }, ctrl.signal)
        .then((data) => {
          if (ctrl.signal.aborted || reqIdRef.current !== id) return;
          const merged = mergeUnique(initialQuotes, data.quotes);
          setDefaultExtra(data.quotes);
          setRemote({
            key: queryKey,
            quotes: merged,
            total: data.total,
            matchTotal: data.matchTotal,
            counts: data.counts,
            hasMore: merged.length < data.total,
          });
        })
        .catch(() => {
          // Keep already loaded rows on screen if background refresh fails.
        });
      return () => ctrl.abort();
    }

    // Filtered or searched view on a large account: cancel any in-flight request (including a slow "Ver más").
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const id = ++reqIdRef.current;

    const run = async () => {
      try {
        const data = await fetchQuotesRange({ filter, term, offset: 0, count: targetCount }, ctrl.signal);
        if (ctrl.signal.aborted || reqIdRef.current !== id) return;
        setRemote({
          key: queryKey,
          quotes: data.quotes,
          total: data.total,
          matchTotal: data.matchTotal,
          counts: data.counts,
          hasMore: data.hasMore,
        });
        setError(null);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError" || reqIdRef.current !== id) return;
        const isHttp = Boolean((err as { isHttp?: boolean })?.isHttp);
        setError({
          key: queryKey,
          offline: !isHttp,
          message: isHttp && err instanceof Error ? err.message : "Sin conexión.",
        });
      }
    };

    const delay = term && !serverChanged ? SEARCH_DEBOUNCE_MS : 0;
    const timer = window.setTimeout(() => void run(), delay);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [allLoaded, isDefaultView, filter, term, queryKey, initialQuotes, total, retryCount]);

  // Derive the active view strictly from the matching key: a result from another search/filter never leaks here.
  const activeError = error && error.key === queryKey ? error : null;
  const hasRemote = !allLoaded && !activeError && remote !== null && remote.key === queryKey;
  const isFetching = !allLoaded && !isDefaultView && !hasRemote && !activeError;

  let shownQuotes: QuoteSummary[];
  let activeTotal: number;
  let matchTotal: number;
  let counts: Partial<Record<QuoteStatus, number>>;
  let hasMore: boolean;

  if (allLoaded) {
    shownQuotes = localPage!.quotes;
    activeTotal = localPage!.total;
    matchTotal = localPage!.matchTotal;
    counts = localPage!.counts;
    hasMore = false;
  } else if (activeError) {
    // Offline or server failure: show matches from rows already in the phone, never a blank list.
    shownQuotes = localPage!.quotes;
    activeTotal = localPage!.total;
    matchTotal = term ? localPage!.matchTotal : total;
    counts = term ? localPage!.counts : initialCounts;
    hasMore = false;
  } else if (isDefaultView) {
    shownQuotes = hasRemote ? remote.quotes : loadedPool;
    activeTotal = hasRemote ? remote.total : total;
    matchTotal = hasRemote ? remote.matchTotal : total;
    counts = hasRemote ? remote.counts : initialCounts;
    hasMore = shownQuotes.length < activeTotal;
  } else if (hasRemote) {
    shownQuotes = remote.quotes;
    activeTotal = remote.total;
    matchTotal = remote.matchTotal;
    counts = remote.counts;
    hasMore = remote.hasMore;
  } else {
    // Switching filter/search: keep previous rows visible (dimmed) until the new response arrives.
    shownQuotes = remote?.quotes ?? loadedPool;
    activeTotal = remote?.total ?? total;
    matchTotal = term ? (remote?.matchTotal ?? total) : total;
    counts = term ? (remote?.counts ?? initialCounts) : initialCounts;
    hasMore = false;
  }

  async function loadMore() {
    if (loadingMore || !hasMore) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const id = ++reqIdRef.current;
    const expectedKey = queryKey;
    const base = shownQuotes;

    setLoadingMore(true);
    try {
      const data = await fetchQuotesRange({ filter, term, offset: base.length, count: PAGE_SIZE }, ctrl.signal);
      if (ctrl.signal.aborted || reqIdRef.current !== id) return;
      const merged = mergeUnique(base, data.quotes);
      if (expectedKey === "all\0") {
        setDefaultExtra((prev) => mergeUnique(prev, data.quotes));
      }
      wantedRef.current[expectedKey] = merged.length;
      setRemote({
        key: expectedKey,
        quotes: merged,
        total: data.total,
        matchTotal: data.matchTotal,
        counts: data.counts,
        hasMore: data.hasMore,
      });
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError" || reqIdRef.current !== id) return;
      const isHttp = Boolean((err as { isHttp?: boolean })?.isHttp);
      toast.error("No se pudieron cargar más cotizaciones", {
        description: isHttp && err instanceof Error ? err.message : "Revisa tu internet e inténtalo otra vez.",
      });
    } finally {
      if (reqIdRef.current === id) setLoadingMore(false);
    }
  }

  // The buttons are those of all the rows, so they do not move while typing; the number does change.
  const options: { key: Filter; label: string; n: number }[] = [
    { key: "all", label: "Todas", n: matchTotal },
    ...ORDER.filter((s) => (initialCounts[s] ?? 0) > 0).map((s) => ({
      key: s,
      label: STATUS_LABEL[s],
      n: counts[s] ?? 0,
    })),
  ];

  const hint = React.useRef<HTMLDivElement>(null);
  const [brand, setBrand] = React.useState<{ x: number; w: number } | null>(null);
  // The first measurement is painted without a transition so the background does not slide in.
  const [ready, setReady] = React.useState(false);

  React.useLayoutEffect(() => {
    const el = hint.current;
    if (!el) return;
    const measure = () => {
      const active = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (active) setBrand({ x: active.offsetLeft, w: active.offsetWidth });
    };
    measure();
    // Older phones: it is measured again when the filter changes.
    if (!window.ResizeObserver) return;
    const ro = new window.ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [filter, matchTotal]);

  React.useEffect(() => {
    if (brand && !ready) requestAnimationFrame(() => setReady(true));
  }, [brand, ready]);

  const now = React.useMemo(() => new Date(nowMs), [nowMs]);
  const remaining = Math.max(0, activeTotal - shownQuotes.length);
  const nextBatch = Math.min(PAGE_SIZE, remaining);
  const showSeeAllLink = !allMode && isDefaultView && shownQuotes.length === initialQuotes.length && hasMore;

  return (
    <>
      <div className="flex flex-col gap-3 border-b px-4 py-3 sm:px-6">
        {searchBox && (
          <div className="relative">
            <SearchIcon
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setError(null);
                setLoadingMore(false);
              }}
              aria-label="Buscar cotización"
              placeholder="Cliente, folio, trabajo, teléfono o total"
              enterKeyHint="search"
              autoComplete="off"
              className="pl-10"
            />
          </div>
        )}
        <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div
            ref={hint}
            role="group"
            aria-label="Filtrar por estado"
            className="relative inline-flex gap-0.5 rounded-xl bg-muted p-1 inset-shadow-well"
          >
            {brand && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-1 bottom-1 left-0 rounded-lg bg-card key",
                  ready && "transition-[translate,width] duration-200 ease-out motion-reduce:transition-none"
                )}
                style={{ translate: `${brand.x}px 0`, width: brand.w }}
              />
            )}
            {options.map((o) => {
              const on = o.key === filter;
              return (
                <button
                  key={o.key}
                  type="button"
                  aria-pressed={on}
                  onClick={(e) => {
                    setFilter(o.key);
                    setError(null);
                    setLoadingMore(false);
                    e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                  }}
                  className={cn(
                    "type-label relative inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-3.5 whitespace-nowrap outline-none transition-[color,scale] duration-150 ease-out focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97]",
                    on ? "text-foreground" : "text-muted-foreground [@media(hover:hover)]:hover:text-foreground"
                  )}
                >
                  {o.label}
                  <span className="type-caption tnum text-muted-foreground">{o.n}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div data-filter={filter} aria-busy={isFetching || undefined}>
        <div className={cn("type-label hidden gap-4 border-b px-6 py-2.5 text-muted-foreground lg:grid", COLUMNS)}>
          <span>Cliente y trabajo</span>
          <span>Total</span>
          <span>Estado</span>
          <span>Fecha</span>
          <span />
          <span />
        </div>

        {/* Top border on each row and a -1 px margin: the divider line stays clean right under the header. */}
        <ul className={cn("-mt-px transition-opacity duration-120", isFetching && "opacity-60")}>
          {shownQuotes.map((q, i) => (
            <QuoteRow key={q.id} quote={q} soon={i < 3} now={now} />
          ))}
        </ul>

        {activeError && (
          <div role="status" className="flex flex-col items-start gap-2 border-t bg-muted/40 px-4 py-4 sm:px-6">
            <p className="type-body-sm text-foreground">
              {activeError.offline ? "Sin conexión. " : `${activeError.message} `}
              {shownQuotes.length > 0
                ? `Solo se muestran ${shownQuotes.length} ${shownQuotes.length === 1 ? "coincidencia" : "coincidencias"} entre las ${loadedPool.length} cotizaciones ya cargadas; puede haber más.`
                : `No hay coincidencias entre las ${loadedPool.length} cotizaciones ya cargadas; puede haber más cuando vuelva la señal.`}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11"
                onClick={() => {
                  setError(null);
                  setRetryCount((n) => n + 1);
                }}
              >
                Reintentar
              </Button>
              {term && (
                <Button type="button" variant="ghost" size="sm" className="h-11" onClick={() => setQuery("")}>
                  <XIcon data-icon="inline-start" />
                  Borrar la búsqueda
                </Button>
              )}
            </div>
          </div>
        )}

        {hasMore && !activeError && (
          <div className="flex flex-col items-center gap-1 border-t px-4 py-3 sm:px-6">
            <p className="type-caption text-center text-muted-foreground">
              {showSeeAllLink
                ? `Se muestran las ${shownQuotes.length} cotizaciones más recientes de ${total}.`
                : `Mostrando ${shownQuotes.length} de ${activeTotal} cotizaciones.`}
            </p>
            {showSeeAllLink ? (
              <Button asChild variant="ghost" size="sm" className="h-11">
                <AppLink href="/?todas=1" scroll={false}>
                  Ver todas
                </AppLink>
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-11"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                aria-busy={loadingMore}
              >
                <BusyLabel busy={loadingMore}>Ver {nextBatch} más</BusyLabel>
              </Button>
            )}
          </div>
        )}
      </div>

      {!isFetching && !activeError && activeTotal === 0 && term && (
        <div className="flex flex-col items-start gap-2 px-4 py-5 sm:px-6">
          <p className="type-body-sm text-foreground">
            Ninguna cotización {filter === "all" ? "" : `${STATUS_LABEL[filter].toLowerCase()} `}coincide con «{term}».
          </p>
          <Button type="button" variant="outline" size="sm" className="h-11" onClick={() => setQuery("")}>
            <XIcon data-icon="inline-start" />
            Borrar la búsqueda
          </Button>
        </div>
      )}
      <p role="status" className="sr-only">
        {isDefaultView ? "" : `${activeTotal} ${activeTotal === 1 ? "cotización" : "cotizaciones"}`}
      </p>
    </>
  );
}

const QuoteRow = React.memo(function QuoteRow({
  quote: q,
  soon,
  now,
}: {
  quote: QuoteSummary;
  soon: boolean;
  now: Date;
}) {
  // Shortcuts only for what waits on the client and only with a phone to write to.
  const phone = normalizePhone(q.client.phone) !== null;
  const remind = phone && (q.status === "accepted" || q.status === "finished" || (q.status === "sent" && !q.overdue));
  const markPaid = q.status === "accepted" || q.status === "finished";
  const money = q.status === "finished" ? `saldo ${money2(balanceOf(q))}` : `anticipo ${money2(q.deposit)}`;
  // Phone: what the status leaves unsaid, in a few words.
  const note = q.status === "accepted" ? "falta el anticipo" : q.status === "finished" ? money2(balanceOf(q)) : shortDate(q.createdAt);
  const owed = q.status === "finished" ? "el saldo" : "el anticipo";
  const name = q.client.name || "Cliente sin nombre";
  // Only while an answer is awaited: once accepted or lost, whether they opened it no longer matters here.
  const opened = q.status === "sent" ? viewsText(q, now) : null;
  const OpenedIcon = openedSinceSent(q) ? EyeIcon : EyeOffIcon;

  return (
    <li data-status={q.status} data-id={q.id} className="relative border-t">
      <AppLink
        href={`/cotizacion/${q.id}`}
        // The ones at the top are opened the most: they are ready before they are tapped.
        soon={soon}
        /* The blue bar marks the row under the pointer or with focus; when pressed, the row sinks. */
        className={cn(
          "group relative block px-4 py-3 lg:py-4 transition-[background-color,box-shadow] duration-120 ease-out before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-r-full before:bg-primary before:opacity-0 before:transition-opacity before:duration-120 hover:bg-muted hover:before:opacity-100 focus-visible:-outline-offset-3! focus-visible:before:opacity-100 active:bg-secondary active:inset-shadow-well has-data-pending:bg-secondary has-data-pending:before:opacity-100 sm:px-6 lg:grid lg:items-center lg:gap-4",
          COLUMNS
        )}
      >
        {/* Phone: name and total, the job, and the status with one note. The shortcuts are inside the quote. */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 lg:block lg:min-w-0">
          <div className="contents min-w-0 lg:flex lg:flex-col lg:gap-0.5">
            <div className="flex min-w-0 items-baseline gap-2">
              <span className="type-heading truncate text-foreground">{name}</span>
              <span className="type-caption tnum hidden shrink-0 text-muted-foreground sm:inline">{q.folio}</span>
            </div>
            <p className="type-caption col-span-full truncate text-muted-foreground max-lg:row-start-2">
              <span className="max-lg:hidden">{TRADE_LABEL[q.job.trade] || q.job.trade} · </span>
              {q.job.description}
            </p>
          </div>
          <span
            className={cn(
              "type-heading tnum shrink-0 lg:hidden",
              q.status === "lost" ? "text-muted-foreground line-through" : "text-foreground"
            )}
          >
            {money2(jobTotal(q))}
          </span>
        </div>

        <div className="hidden min-w-0 lg:block">
          {/* Lost: the total struck through, like a canceled ticket. */}
          <p
            className={cn(
              "type-heading tnum truncate",
              q.status === "lost" ? "text-muted-foreground line-through" : "text-foreground"
            )}
          >
            {money2(jobTotal(q))}
          </p>
          <p className="type-caption tnum truncate text-muted-foreground">{money}</p>
        </div>

        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 lg:mt-0">
          <StatusBadge plain status={q.status} overdue={q.overdue} />
          {opened ? (
            <span className="type-caption tnum flex min-w-0 items-start gap-1.5 text-muted-foreground lg:basis-full">
              <OpenedIcon aria-hidden className="mt-0.75 size-3.5 shrink-0" />
              {opened}
            </span>
          ) : (
            <span className="type-caption tnum text-muted-foreground lg:hidden">{note}</span>
          )}
        </div>

        <div className="type-caption hidden text-muted-foreground lg:block">{shortDate(q.createdAt)}</div>
        <span aria-hidden className="hidden lg:block" />

        <ChevronRightIcon
          aria-hidden
          className="hidden size-5 text-muted-foreground transition-[translate,color] duration-200 ease-out group-hover:translate-x-0.5 group-hover:text-foreground lg:block"
        />
      </AppLink>
      {/* Desktop: outside the link (a button cannot go inside one) and above it, in their own column.
          On phones "Hoy" has them for what is pending, and each quote its bar. */}
      {(remind || markPaid) && (
        <div className="absolute top-1/2 right-[60px] flex -translate-y-1/2 gap-2 max-lg:hidden">
          {remind && (
            <ReminderButton
              quote={q}
              variant="outline"
              size="icon-sm"
              className="hit-44"
              label={markPaid ? `Pedir ${owed} a ${name} por WhatsApp` : `Mandar recordatorio a ${name} por WhatsApp`}
              icon={<WhatsAppIcon />}
            />
          )}
          {markPaid && (
            <MarkPaidButton quote={q} variant="outline" size="icon-sm" className="hit-44" label={`Ya recibí ${owed} de ${name}`}>
              <BanknoteIcon />
            </MarkPaidButton>
          )}
        </div>
      )}
    </li>
  );
});
