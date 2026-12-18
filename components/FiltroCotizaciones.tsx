"use client";

import * as React from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { coincide } from "@/lib/buscar";
import type { QuoteStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filtro = "todas" | QuoteStatus;

/* Orden del filtro: el camino de una cotización, con "Perdida" al final. */
const ORDEN: QuoteStatus[] = ["borrador", "enviada", "aceptada", "anticipo_pagado", "perdida"];

/** Con más filas que estas, la lista ya no cabe en una pantalla del celular y aparece el buscador. */
export const BUSCAR_DESDE = 5;

/** Lo que el buscador necesita de cada fila: `id` es el `data-id` de su `<li>`. */
export type FilaBuscable = { id: string; status: QuoteStatus; texto: string };

/*
 * Filtro por estado de la lista del tablero. Las filas las pinta el servidor
 * con `data-status`; aquí solo se cambia `data-filtro` y el CSS de globals.css
 * oculta las que no coinciden, así la lista no se vuelve a renderizar.
 * El fondo del botón activo se desliza al nuevo (200 ms, ease-out): se usa
 * muchas veces, así que es corto y no anima las filas.
 *
 * El buscador (nombre, folio o trabajo) sigue la misma idea: las filas que no coinciden se
 * ocultan con una regla de CSS por `data-id`, sin volver a pintar la lista.
 */
export default function FiltroCotizaciones({
  filas,
  children,
}: {
  filas: FilaBuscable[];
  children: React.ReactNode;
}) {
  const [filtro, setFiltro] = React.useState<Filtro>("todas");
  const [busqueda, setBusqueda] = React.useState("");
  const buscador = filas.length > BUSCAR_DESDE;
  const termino = buscador ? busqueda.trim() : "";
  const halladas = termino ? filas.filter((f) => coincide(f.texto, termino)) : filas;
  const ocultas = termino ? filas.filter((f) => !halladas.includes(f)) : [];

  const conteo: Partial<Record<QuoteStatus, number>> = {};
  const hay: Partial<Record<QuoteStatus, boolean>> = {};
  for (const f of filas) hay[f.status] = true;
  for (const f of halladas) conteo[f.status] = (conteo[f.status] ?? 0) + 1;

  // Los botones son los de todas las filas, para que no se muevan al escribir; el número sí cambia.
  const opciones: { key: Filtro; label: string; n: number }[] = [
    { key: "todas", label: "Todas", n: halladas.length },
    ...ORDEN.filter((s) => hay[s]).map((s) => ({
      key: s,
      label: STATUS_LABEL[s],
      n: conteo[s] ?? 0,
    })),
  ];

  const pista = React.useRef<HTMLDivElement>(null);
  const [marca, setMarca] = React.useState<{ x: number; w: number } | null>(null);
  // La primera medida se pinta sin transición para que el fondo no entre deslizándose.
  const [listo, setListo] = React.useState(false);

  React.useLayoutEffect(() => {
    const el = pista.current;
    if (!el) return;
    const medir = () => {
      const activo = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (activo) setMarca({ x: activo.offsetLeft, w: activo.offsetWidth });
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [filtro]);

  React.useEffect(() => {
    if (marca && !listo) requestAnimationFrame(() => setListo(true));
  }, [marca, listo]);

  const visibles = filtro === "todas" ? halladas.length : (conteo[filtro] ?? 0);

  return (
    <>
      <div className="flex flex-col gap-3 border-b-[1.5px] border-dashed border-cut px-4 py-3 sm:px-6">
        {buscador && (
          <div className="relative">
            <SearchIcon
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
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
            ref={pista}
            role="group"
            aria-label="Filtrar por estado"
            className="relative inline-flex gap-0.5 rounded-xl bg-muted p-1 inset-shadow-well"
          >
            {marca && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-1 bottom-1 left-0 rounded-lg bg-card key",
                  listo && "transition-[translate,width] duration-200 ease-out motion-reduce:transition-none"
                )}
                style={{ translate: `${marca.x}px 0`, width: marca.w }}
              />
            )}
            {opciones.map((o) => {
              const on = o.key === filtro;
              return (
                <button
                  key={o.key}
                  type="button"
                  aria-pressed={on}
                  onClick={(e) => {
                    setFiltro(o.key);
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

      {ocultas.length > 0 && (
        <style>{ocultas.map((f) => `[data-filtro] [data-id="${CSS.escape(f.id)}"]`).join(",") + "{display:none}"}</style>
      )}
      <div data-filtro={filtro}>{children}</div>
      {visibles === 0 && termino && (
        <div className="flex flex-col items-start gap-2 px-4 py-5 sm:px-6">
          <p className="type-body-sm text-foreground">
            Ninguna cotización {filtro === "todas" ? "" : `${STATUS_LABEL[filtro].toLowerCase()} `}coincide con «{termino}».
          </p>
          <Button type="button" variant="outline" size="sm" className="h-11" onClick={() => setBusqueda("")}>
            <XIcon data-icon="inline-start" />
            Borrar la búsqueda
          </Button>
        </div>
      )}
      <p role="status" className="sr-only">
        {filtro === "todas" && !termino ? "" : `${visibles} ${visibles === 1 ? "cotización" : "cotizaciones"}`}
      </p>
    </>
  );
}
