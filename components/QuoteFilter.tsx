"use client";

import * as React from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { matchesNumber, normalizeSearch } from "@/lib/search";
import type { QuoteStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filter = "all" | QuoteStatus;

/* Filter order: the path of a quote, with "Perdida" at the end. */
const ORDER: QuoteStatus[] = ["draft", "sent", "accepted", "deposit_paid", "finished", "closed", "lost"];

/** With more rows than this, the list no longer fits on a phone screen and the search box appears. */
export const SEARCH_FROM = 5;

/** What the search box needs from each row: `id` is the `data-id` of its `<li>`. */
export type SearchableRow = { id: string; status: QuoteStatus; text: string; phone: string; amount: string };

/*
 * Filter by status of the dashboard list. The rows are painted by the server
 * with `data-status`; here only `data-filter` is changed and the CSS in globals.css
 * hides the ones that do not match, so the list is not rendered again.
 * The active button's background slides to the new one (200 ms, ease-out): it is used
 * many times, so it is short and does not animate the rows.
 *
 * The search box (name, folio, job, phone or total) follows the same idea: rows that do not match are
 * hidden with a CSS rule by `data-id`, without repainting the list.
 */
export default function QuoteFilter({
  rows,
  children,
}: {
  rows: SearchableRow[];
  children: React.ReactNode;
}) {
  const [filter, setFilter] = React.useState<Filter>("all");
  const [query, setQuery] = React.useState("");
  const searchBox = rows.length > SEARCH_FROM;
  const term = searchBox ? query.trim() : "";

  // Pre-normalize row text once so typing does not re-run NFD normalization for every row on every keystroke.
  const indexed = React.useMemo(
    () => rows.map((r) => ({ ...r, norm: normalizeSearch(r.text) })),
    [rows]
  );

  const { matches, hidden } = React.useMemo(() => {
    const words = term ? normalizeSearch(term).split(" ").filter(Boolean) : [];
    if (!words.length) return { matches: indexed, hidden: [] as typeof indexed };
    const matched: typeof indexed = [];
    const notMatched: typeof indexed = [];
    for (const r of indexed) {
      if (words.every((w) => r.norm.includes(w)) || matchesNumber(r, term)) matched.push(r);
      else notMatched.push(r);
    }
    return { matches: matched, hidden: notMatched };
  }, [indexed, term]);

  const counts: Partial<Record<QuoteStatus, number>> = {};
  const has: Partial<Record<QuoteStatus, boolean>> = {};
  for (const f of rows) has[f.status] = true;
  for (const f of matches) counts[f.status] = (counts[f.status] ?? 0) + 1;

  // The buttons are those of all the rows, so they do not move while typing; the number does change.
  const options: { key: Filter; label: string; n: number }[] = [
    { key: "all", label: "Todas", n: matches.length },
    ...ORDER.filter((s) => has[s]).map((s) => ({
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
  }, [filter]);

  React.useEffect(() => {
    if (brand && !ready) requestAnimationFrame(() => setReady(true));
  }, [brand, ready]);

  const visible = filter === "all" ? matches.length : (counts[filter] ?? 0);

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
              onChange={(e) => setQuery(e.target.value)}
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

      {hidden.length > 0 && (
        <style>{hidden.map((f) => `[data-filter] [data-id="${CSS.escape(f.id)}"]`).join(",") + "{display:none}"}</style>
      )}
      <div data-filter={filter}>{children}</div>
      {visible === 0 && term && (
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
        {filter === "all" && !term ? "" : `${visible} ${visible === 1 ? "cotización" : "cotizaciones"}`}
      </p>
    </>
  );
}
