"use client";

import * as React from "react";
import type { QuoteStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filtro = "todas" | QuoteStatus;

/* Orden del filtro: el camino de una cotización, con "Perdida" al final. */
const ORDEN: QuoteStatus[] = ["borrador", "enviada", "aceptada", "anticipo_pagado", "perdida"];

/*
 * Filtro por estado de la lista del tablero. Las filas las pinta el servidor
 * con `data-status`; aquí solo se cambia `data-filtro` y el CSS de globals.css
 * oculta las que no coinciden, así la lista no se vuelve a renderizar.
 * El fondo del botón activo se desliza al nuevo (200 ms, ease-out): se usa
 * muchas veces, así que es corto y no anima las filas.
 */
export default function FiltroCotizaciones({
  conteo,
  total,
  children,
}: {
  conteo: Partial<Record<QuoteStatus, number>>;
  total: number;
  children: React.ReactNode;
}) {
  const [filtro, setFiltro] = React.useState<Filtro>("todas");
  const opciones: { key: Filtro; label: string; n: number }[] = [
    { key: "todas", label: "Todas", n: total },
    ...ORDEN.filter((s) => (conteo[s] ?? 0) > 0).map((s) => ({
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

  const visibles = filtro === "todas" ? total : (conteo[filtro] ?? 0);

  return (
    <>
      <div className="border-b-[1.5px] border-dashed border-cut px-4 py-3 sm:px-6">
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

      <div data-filtro={filtro}>{children}</div>
      <p role="status" className="sr-only">
        {filtro === "todas" ? "" : `${visibles} ${visibles === 1 ? "cotización" : "cotizaciones"}`}
      </p>
    </>
  );
}
