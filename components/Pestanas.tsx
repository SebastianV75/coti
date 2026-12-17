"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Enlace from "@/components/Enlace";
import { EASE_OUT, movimientoReducido } from "@/lib/client/movimiento";
import { cn } from "@/lib/utils";

const DURACION = 220;

/**
 * Cambio de pestaña en curso. Vive fuera del componente: el fondo empieza a deslizarse al
 * tocar, y si la página nueva llega antes de que termine, su barra lo sigue desde donde iba.
 */
let cambio: { de?: string; a?: string; inicio: number } = { inicio: 0 };

/** Las secciones de la app. La tocada se marca de inmediato, sin esperar a que llegue su página. */
export default function Pestanas({
  items,
  active,
  mobile = false,
  className,
}: {
  items: { key: string; href: string; label: string }[];
  active?: string;
  mobile?: boolean;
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
          `translateX(${origen.offsetLeft - destino.offsetLeft}px) scaleX(${origen.offsetWidth / destino.offsetWidth})`,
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
        return (
          <Enlace
            key={n.key}
            href={n.href}
            data-pestana={n.key}
            aria-current={n.key === active ? "page" : undefined}
            onNavigate={() => setTocada(n.key)}
            className={cn(
              "relative flex h-11 items-center rounded-lg font-semibold select-none transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.97]",
              mobile ? "flex-auto justify-center px-1 text-[0.8125rem] min-[400px]:text-sm" : "px-3 text-sm",
              on ? "text-foreground" : "text-muted-foreground hover:bg-card/60 hover:text-foreground"
            )}
          >
            {on && (
              <span aria-hidden data-fondo="" className="absolute inset-0 -z-10 origin-left rounded-lg bg-card shadow-sm" />
            )}
            {n.label}
          </Enlace>
        );
      })}
    </nav>
  );
}
