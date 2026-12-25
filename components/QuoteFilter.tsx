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
import {
  clearQuoteListPlace,
  consumeQuoteListPlace,
  onQuoteListReset,
  saveQuoteListPlace,
} from "@/lib/client/quote-list-place";
import { quoteIdFromHref, restoreFilterState } from "@/lib/quote-list-place";
import {
  deriveQuoteFilterView,
  mergeUniqueQuotes,
  type FetchedQuotes,
  type PagedError,
  type QuoteListFilter,
} from "@/lib/quote-filter-state";
import type { QuoteSummary } from "@/lib/quote-summary";
import { openedSinceSent, viewsText } from "@/lib/quote-views";
import type { QuotePage } from "@/lib/search";
import type { QuoteStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";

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

async function fetchQuotesRange(
  opts: { filter: QuoteListFilter; term: string; offset: number; count: number },
  signal?: AbortSignal
): Promise<QuotePage & { fetchedCount: number }> {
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

  return last
    ? { ...last, quotes, fetchedCount: quotes.length }
    : { quotes: [], total: 0, matchTotal: 0, counts: {}, allCounts: {}, hasMore: false, fetchedCount: 0 };
}

/**
 * Filterable, searchable, paginated list of quotes on the dashboard.
 * When every quote fits in the initial page (`initialQuotes.length >= total`), filtering and
 * searching stay synchronous in memory with zero requests. With hundreds or thousands of quotes,
 * one single effect fulfills whatever `deriveQuoteFilterView` plans (filter, search, "Ver más",
 * or refresh after returning to the app), aborting superseded requests automatically.
 */
export default function QuoteFilter({
  businessId,
  initialQuotes,
  total,
  initialCounts,
  allMode = false,
  nowMs,
}: {
  businessId: string;
  initialQuotes: QuoteSummary[];
  total: number;
  initialCounts: Partial<Record<QuoteStatus, number>>;
  /** True on /?todas=1: offers "Ver más" directly instead of linking back to /?todas=1. */
  allMode?: boolean;
  /** Server render timestamp so relative "abrió" dates hydrate without mismatch. */
  nowMs: number;
}) {
  const [filter, setFilter] = React.useState<QuoteListFilter>("all");
  const [query, setQuery] = React.useState("");
  const [wanted, setWanted] = React.useState<Record<string, number>>({});
  const [fetched, setFetched] = React.useState<FetchedQuotes | null>(null);
  const [error, setError] = React.useState<PagedError | null>(null);
  const [retry, setRetry] = React.useState(0);

  const searchBox = total > SEARCH_FROM;
  const term = searchBox ? query.trim() : "";

  const view = React.useMemo(
    () =>
      deriveQuoteFilterView({
        initialQuotes,
        total,
        initialCounts,
        filter,
        term,
        wanted,
        retry,
        fetched,
        error,
        pageSize: PAGE_SIZE,
      }),
    [initialQuotes, total, initialCounts, filter, term, wanted, retry, fetched, error]
  );

  const { plan } = view;

  // Restore search, filter, expanded count and scroll position when returning from a quote.
  const restoredRef = React.useRef(false);
  const pendingScrollRef = React.useRef<{ y: number; filter: QuoteListFilter; query: string; wanted: number } | null>(null);
  const userScrolledRef = React.useRef(false);
  const latestRef = React.useRef({
    businessId,
    allMode,
    filter,
    query,
    wanted: wanted[view.key] ?? 0,
  });

  React.useLayoutEffect(() => {
    latestRef.current = {
      businessId,
      allMode,
      filter,
      query,
      wanted: wanted[view.key] ?? 0,
    };
  }, [businessId, allMode, filter, query, wanted, view.key]);

  React.useLayoutEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    const saved = consumeQuoteListPlace({ businessId });
    if (!saved) return;
    const next = restoreFilterState(saved, { searchBox });
    userScrolledRef.current = false;
    pendingScrollRef.current = {
      y: next.scrollY,
      filter: next.filter,
      query: next.query,
      wanted: saved.wanted,
    };
    setFilter(next.filter);
    setQuery(next.query);
    setWanted(next.wanted);
  }, [businessId, searchBox]);

  // Cancel pending scroll restoration if the contractor scrolls manually while slow data loads.
  React.useEffect(() => {
    const onManualScroll = () => {
      userScrolledRef.current = true;
      pendingScrollRef.current = null;
    };
    window.addEventListener("wheel", onManualScroll, { passive: true });
    window.addEventListener("touchmove", onManualScroll, { passive: true });
    return () => {
      window.removeEventListener("wheel", onManualScroll);
      window.removeEventListener("touchmove", onManualScroll);
    };
  }, []);

  // Once the restored filter/search/Ver más rows are in the DOM (or offline fallback rendered), restore scroll.
  React.useLayoutEffect(() => {
    const pending = pendingScrollRef.current;
    if (!pending) return;
    const currentWanted = wanted[view.key] ?? 0;
    if (filter !== pending.filter || query !== pending.query || currentWanted < pending.wanted) return;
    if (plan !== null) return;
    pendingScrollRef.current = null;
    if (userScrolledRef.current) return;
    const y = pending.y;
    window.scrollTo(0, y);
    const raf = window.requestAnimationFrame(() => {
      if (!userScrolledRef.current && Math.abs(window.scrollY - y) > 2) {
        window.scrollTo(0, y);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [filter, query, wanted, view.key, view.shownQuotes.length, view.activeError, plan]);

  // Save list place right before navigating from the dashboard to any quote (QuoteFilter or TodayList).
  React.useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest?.<HTMLAnchorElement>("a[href]");
      if (!anchor || (anchor.target && anchor.target !== "_self")) return;
      const quoteId = quoteIdFromHref(anchor.href, window.location.origin);
      if (!quoteId) return;
      saveQuoteListPlace({ ...latestRef.current, quoteId, scrollY: window.scrollY });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Clicking "Inicio" / Logo in the bar resets the list to clean default at the top.
  React.useEffect(
    () =>
      onQuoteListReset(() => {
        pendingScrollRef.current = null;
        setFilter("all");
        setQuery("");
        setWanted({});
        setFetched(null);
        setError(null);
        window.scrollTo(0, 0);
      }),
    []
  );

  // One effect owns every remote fetch: React's cleanup aborts any in-flight request when
  // filter, search, wanted count or the server snapshot changes.
  React.useEffect(() => {
    if (!plan) return;
    const ctrl = new AbortController();

    const run = async () => {
      try {
        const data = await fetchQuotesRange(
          { filter: plan.filter, term: plan.term, offset: plan.offset, count: plan.count },
          ctrl.signal
        );
        if (ctrl.signal.aborted) return;
        const items = plan.prefix.length ? mergeUniqueQuotes(plan.prefix, data.quotes) : data.quotes;
        setFetched({
          key: plan.key,
          snapshot: initialQuotes,
          wanted: plan.wanted,
          nextOffset: plan.offset + data.fetchedCount,
          items,
          total: data.total,
          hasMore: data.hasMore,
          meta: { matchTotal: data.matchTotal, counts: data.counts },
        });
        setError(null);
      } catch (err) {
        if (ctrl.signal.aborted || (err as { name?: string })?.name === "AbortError") return;
        const isHttp = Boolean((err as { isHttp?: boolean })?.isHttp);
        const message = isHttp && err instanceof Error ? err.message : "Revisa tu internet e inténtalo otra vez.";
        setError({
          key: plan.key,
          snapshot: initialQuotes,
          wanted: plan.wanted,
          retry,
          offline: !isHttp,
          message: isHttp ? message : "Sin conexión.",
        });
        if (plan.isLoadMore) {
          toast.error("No se pudieron cargar más cotizaciones", { description: message });
        }
      }
    };

    const delay = plan.term && plan.isSwitching ? SEARCH_DEBOUNCE_MS : 0;
    const timer = window.setTimeout(() => void run(), delay);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [plan, initialQuotes, retry]);

  // The buttons are those of all the rows, so they do not move while typing; the number does change.
  // Keep the active filter chip visible even if its last quote changed status while viewing it.
  const options: { key: QuoteListFilter; label: string; n: number }[] = [
    { key: "all", label: "Todas", n: view.matchTotal },
    ...ORDER.filter((s) => (initialCounts[s] ?? 0) > 0 || s === filter).map((s) => ({
      key: s,
      label: STATUS_LABEL[s],
      n: view.counts[s] ?? 0,
    })),
  ];

  const scroller = React.useRef<HTMLDivElement>(null);
  const hint = React.useRef<HTMLDivElement>(null);
  const [brand, setBrand] = React.useState<{ x: number; w: number } | null>(null);
  // The first measurement is painted without a transition so the background does not slide in.
  const [ready, setReady] = React.useState(false);

  React.useLayoutEffect(() => {
    const el = hint.current;
    if (!el) return;
    const measure = () => {
      const active = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!active) return;
      setBrand({ x: active.offsetLeft, w: active.offsetWidth });
      const strip = scroller.current;
      if (strip) {
        const left = active.offsetLeft;
        const right = left + active.offsetWidth;
        if (left < strip.scrollLeft) strip.scrollLeft = Math.max(0, left - 8);
        else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth + 8;
      }
    };
    measure();
    // Older phones: it is measured again when the filter changes.
    if (!window.ResizeObserver) return;
    const ro = new window.ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [filter, view.matchTotal]);

  React.useEffect(() => {
    if (brand && !ready) requestAnimationFrame(() => setReady(true));
  }, [brand, ready]);

  const now = React.useMemo(() => new Date(nowMs), [nowMs]);
  const remaining = Math.max(0, view.activeTotal - view.shownQuotes.length);
  const nextBatch = Math.max(1, Math.min(PAGE_SIZE, remaining || PAGE_SIZE));
  const showSeeAllLink = !allMode && view.isDefaultView && view.shownQuotes.length === initialQuotes.length && view.hasMore;

  function requestMore() {
    if (view.isLoadingMore || !view.hasMore) return;
    const currentBatchWanted = fetched && fetched.key === view.key ? fetched.wanted : 0;
    const nextWanted = Math.max(wanted[view.key] ?? 0, currentBatchWanted, view.shownQuotes.length) + PAGE_SIZE;
    setError(null);
    setWanted((prev) => ({ ...prev, [view.key]: nextWanted }));
    setRetry((n) => n + 1);
  }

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
                pendingScrollRef.current = null;
                setQuery(e.target.value);
                setError(null);
              }}
              aria-label="Buscar cotización"
              placeholder="Cliente, folio, trabajo, teléfono o total"
              enterKeyHint="search"
              autoComplete="off"
              className="pl-10"
            />
          </div>
        )}
        <div ref={scroller} className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div
            ref={hint}
            role="group"
            aria-label="Filtrar por estado"
            className="relative inline-flex gap-0.5 rounded-xl bg-muted p-1 inset-shadow-well"
          >
            {/* `transform`, not `translate`: an inline style gets no fallback for Chrome before 104. */}
            {brand && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-1 bottom-1 left-0 rounded-lg bg-card key",
                  ready && "transition-[transform,width] duration-200 ease-out motion-reduce:transition-none"
                )}
                style={{ transform: `translateX(${brand.x}px)`, width: brand.w }}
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
                    pendingScrollRef.current = null;
                    setFilter(o.key);
                    setError(null);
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

      <div data-filter={filter} aria-busy={view.isFetching || undefined}>
        <div className={cn("type-label hidden gap-4 border-b px-6 py-2.5 text-muted-foreground lg:grid", COLUMNS)}>
          <span>Cliente y trabajo</span>
          <span>Total</span>
          <span>Estado</span>
          <span>Fecha</span>
          <span />
          <span />
        </div>

        {/* Top border on each row and a -1 px margin: the divider line stays clean right under the header. */}
        <ul className={cn("-mt-px transition-opacity duration-120", view.isFetching && "opacity-60")}>
          {view.shownQuotes.map((q, i) => (
            <QuoteRow key={q.id} quote={q} soon={i < 3} now={now} />
          ))}
        </ul>

        {view.activeError && (
          <div role="status" className="flex flex-col items-start gap-2 border-t bg-muted/40 px-4 py-4 sm:px-6">
            <p className="type-body-sm text-foreground">
              {view.activeError.offline ? "Sin conexión. " : `${view.activeError.message} `}
              {view.shownQuotes.length > 0
                ? `Solo se muestran ${view.shownQuotes.length} ${view.shownQuotes.length === 1 ? "coincidencia" : "coincidencias"} entre las ${view.loadedPool.length} cotizaciones ya cargadas; puede haber más.`
                : `No hay coincidencias entre las ${view.loadedPool.length} cotizaciones ya cargadas; puede haber más cuando vuelva la señal.`}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11"
                onClick={() => {
                  setError(null);
                  setRetry((n) => n + 1);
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

        {view.hasMore && !view.activeError && (
          <div className="flex flex-col items-center gap-1 border-t px-4 py-3 sm:px-6">
            <p className="type-caption text-center text-muted-foreground">
              {showSeeAllLink
                ? `Se muestran las ${view.shownQuotes.length} cotizaciones más recientes de ${total}.`
                : `Mostrando ${view.shownQuotes.length} de ${view.activeTotal} cotizaciones.`}
            </p>
            {showSeeAllLink ? (
              <Button asChild variant="ghost" size="sm" className="h-11">
                <AppLink href="/?todas=1" scroll={false} onClick={() => clearQuoteListPlace()}>
                  Ver todas
                </AppLink>
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-11"
                onClick={requestMore}
                disabled={view.isLoadingMore}
                aria-busy={view.isLoadingMore}
              >
                <BusyLabel busy={view.isLoadingMore} busyText="Cargando…">
                  Ver {nextBatch} más
                </BusyLabel>
              </Button>
            )}
          </div>
        )}
      </div>

      {!view.isFetching && !view.activeError && view.activeTotal === 0 && (term || filter !== "all") && (
        <div className="flex flex-col items-start gap-2 px-4 py-5 sm:px-6">
          {term ? (
            <>
              <p className="type-body-sm text-foreground">
                Ninguna cotización {filter === "all" ? "" : `${STATUS_LABEL[filter].toLowerCase()} `}coincide con «{term}».
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11"
                onClick={() => {
                  pendingScrollRef.current = null;
                  setQuery("");
                }}
              >
                <XIcon data-icon="inline-start" />
                Borrar la búsqueda
              </Button>
            </>
          ) : (
            <>
              <p className="type-body-sm text-foreground">
                No quedan cotizaciones en «{STATUS_LABEL[filter as QuoteStatus]}».
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11"
                onClick={() => {
                  pendingScrollRef.current = null;
                  setFilter("all");
                }}
              >
                Ver todas
              </Button>
            </>
          )}
        </div>
      )}
      <p role="status" className="sr-only">
        {view.isDefaultView ? "" : `${view.activeTotal} ${view.activeTotal === 1 ? "cotización" : "cotizaciones"}`}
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
