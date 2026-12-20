"use client";

import * as React from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isMatch } from "@/lib/search";
import type { QuoteStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filter = "all" | QuoteStatus;

/* Orden del filtro: el camino de una cotización, con "Perdida" al final. */
const ORDER: QuoteStatus[] = ["draft", "sent", "accepted", "deposit_paid", "lost"];

/** Con más filas que estas, la lista ya no cabe en una pantalla del celular y aparece el buscador. */
export const SEARCH_FROM = 5;

/** Lo que el buscador necesita de cada fila: `id` es el `data-id` de su `<li>`. */
export type SearchableRow = { id: string; status: QuoteStatus; text: string };

/*
 * Filtro por estado de la lista del tablero. Las filas las pinta el servidor
 * con `data-status`; aquí solo se cambia `data-filter` y el CSS de globals.css
 * oculta las que no coinciden, así la lista no se vuelve a renderizar.
 * El fondo del botón activo se desliza al nuevo (200 ms, ease-out): se usa
 * muchas veces, así que es corto y no anima las filas.
 *
 * El buscador (nombre, folio o trabajo) sigue la misma idea: las filas que no coinciden se
 * ocultan con una regla de CSS por `data-id`, sin volver a pintar la lista.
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
  const matches = term ? rows.filter((f) => isMatch(f.text, term)) : rows;
  const hidden = term ? rows.filter((f) => !matches.includes(f)) : [];

  const counts: Partial<Record<QuoteStatus, number>> = {};
  const has: Partial<Record<QuoteStatus, boolean>> = {};
  for (const f of rows) has[f.status] = true;
  for (const f of matches) counts[f.status] = (counts[f.status] ?? 0) + 1;

  // Los botones son los de todas las filas, para que no se muevan al escribir; el número sí cambia.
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
  // La primera medida se pinta sin transición para que el fondo no entre deslizándose.
  const [ready, setReady] = React.useState(false);

  React.useLayoutEffect(() => {
    const el = hint.current;
    if (!el) return;
    const measure = () => {
      const active = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (active) setBrand({ x: active.offsetLeft, w: active.offsetWidth });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [filter]);

  React.useEffect(() => {
    if (brand && !ready) requestAnimationFrame(() => setReady(true));
  }, [brand, ready]);

  const visible = filter === "all" ? matches.length : (counts[filter] ?? 0);

  return (
    <>
      <div className="flex flex-col gap-3 border-b-[1.5px] border-dashed border-cut px-4 py-3 sm:px-6">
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
              placeholder="Buscar por cliente, folio o trabajo"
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
                  <span className="type-code tnum text-muted-foreground">{o.n}</span>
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
