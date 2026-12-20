"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useBarraAngosta } from "@/components/ColapsarBarra";
import Enlace from "@/components/Enlace";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EASE_OUT, movimientoReducido } from "@/lib/client/movimiento";
import { cn } from "@/lib/utils";

const DURACION = 220;

/**
 * Cambio de pestaña en curso. Vive fuera del componente: el fondo empieza a deslizarse al
 * tocar, y si la página nueva llega antes de que termine, su barra lo sigue desde donde iba.
 */
let cambio: { de?: string; a?: string; inicio: number } = { inicio: 0 };

/**
 * Las secciones de la app. La tocada se marca de inmediato, sin esperar a que llegue su página.
 * `barra`: la barra de abajo del celular, con el ícono sobre el nombre, al alcance del pulgar.
 * `lateral`: la lista de la barra lateral de escritorio, una sección por renglón con su ícono.
 */
export default function Pestanas({
  items,
  active,
  barra = false,
  lateral = false,
  className,
}: {
  items: { key: string; href: string; label: string; icon?: React.ReactNode }[];
  active?: string;
  barra?: boolean;
  lateral?: boolean;
  className?: string;
}) {
  const [tocada, setTocada] = useState<string | null>(null);
  const marcada = tocada ?? active;
  const nav = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (cambio.a !== marcada) cambio = { de: cambio.a, a: marcada, inicio: performance.now() };
    const { de, a, inicio } = cambio;
    const transcurrido = performance.now() - inicio;
    if (!de || !a || transcurrido >= DURACION || movimientoReducido()) return;
    const buscar = (key: string) => nav.current?.querySelector<HTMLElement>(`[data-pestana="${key}"]`);
    const [origen, destino] = [buscar(de), buscar(a)];
    const fondo = destino?.querySelector("[data-fondo]");
    // Ancho 0: es la barra del otro tamaño de pantalla, que está oculta.
    if (!origen?.offsetWidth || !destino?.offsetWidth || !fondo) return;
    const animacion = fondo.animate(
      {
        transform: [
          `translate(${origen.offsetLeft - destino.offsetLeft}px, ${origen.offsetTop - destino.offsetTop}px) scaleX(${origen.offsetWidth / destino.offsetWidth})`,
          "none",
        ],
      },
      { duration: DURACION, easing: EASE_OUT }
    );
    animacion.currentTime = transcurrido;
    return () => animacion.cancel();
  }, [marcada]);

  return (
    <nav ref={nav} aria-label="Principal" className={cn("relative isolate", className)}>
      {items.map((n) => {
        const on = n.key === marcada;
        const enlace = (
          <Enlace
            key={n.key}
            href={n.href}
            data-pestana={n.key}
            aria-current={n.key === active ? "page" : undefined}
            onNavigate={() => setTocada(n.key)}
            className={cn(
              "relative flex items-center font-semibold select-none transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.97]",
              barra
                ? "group/pestana min-h-14 flex-1 flex-col justify-center gap-0.5 text-xs [-webkit-touch-callout:none]"
                : lateral
                  ? "hit-44 h-10 gap-3 rounded-lg px-3 text-sm"
                  : "h-11 rounded-lg px-3 text-sm",
              on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              !barra && !on && (lateral ? "hover:bg-muted" : "hover:bg-card/60")
            )}
          >
            {barra ? (
              /* El fondo va detrás del ícono, como una ficha: se ve con el pulgar encima del nombre. */
              <span className="relative isolate flex h-8 w-14 items-center justify-center">
                {on && (
                  <span aria-hidden data-fondo="" className="absolute inset-0 -z-10 rounded-full bg-primary-soft" />
                )}
                <span aria-hidden className={cn("[&_svg]:size-[22px]", on && "text-primary-soft-foreground")}>
                  {n.icon}
                </span>
              </span>
            ) : (
              <>
                {on && <span aria-hidden data-fondo="" className="absolute inset-0 -z-10 origin-left rounded-lg bg-card shadow-sm" />}
                {lateral && (
                  <span aria-hidden className={cn("flex [&_svg]:size-[18px]", on && "text-primary-text")}>
                    {n.icon}
                  </span>
                )}
              </>
            )}
            {lateral ? <span data-etiqueta="">{n.label}</span> : n.label}
          </Enlace>
        );
        return lateral ? (
          <Rotulo key={n.key} texto={n.label}>
            {enlace}
          </Rotulo>
        ) : (
          enlace
        );
      })}
    </nav>
  );
}

/** Nombre de un ícono de la barra lateral angosta, en un tooltip. Con la barra ancha el nombre ya se ve y no aparece. */
export function Rotulo({ texto, children }: { texto: string; children: React.ReactElement }) {
  const angosta = useBarraAngosta();
  const [abierto, setAbierto] = useState(false);
  return (
    <Tooltip open={angosta && abierto} onOpenChange={setAbierto}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{texto}</TooltipContent>
    </Tooltip>
  );
}
