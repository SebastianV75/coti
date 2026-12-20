"use client";

import { useLayoutEffect, useRef, useState } from "react";
import AppLink from "@/components/Enlace";
import { EASE_OUT, reducedMotion } from "@/lib/client/movimiento";
import { cn } from "@/lib/utils";

const DURATION = 220;

/**
 * Cambio de pestaña en curso. Vive fuera del componente: el fondo empieza a deslizarse al
 * tocar, y si la página nueva llega antes de que termine, su barra lo sigue desde donde iba.
 */
let change: { de?: string; a?: string; start: number } = { start: 0 };

/**
 * Las secciones de la app. La tocada se marca de inmediato, sin esperar a que llegue su página.
 * `barra`: la barra de abajo del celular, con el ícono sobre el nombre, al alcance del pulgar.
 */
export default function NavTabs({
  items,
  active,
  bar = false,
  className,
}: {
  items: { key: string; href: string; label: string; icon?: React.ReactNode }[];
  active?: string;
  bar?: boolean;
  className?: string;
}) {
  const [touched, setTouched] = useState<string | null>(null);
  const marked = touched ?? active;
  const nav = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (change.a !== marked) change = { de: change.a, a: marked, start: performance.now() };
    const { de, a, start } = change;
    const elapsed = performance.now() - start;
    if (!de || !a || elapsed >= DURATION || reducedMotion()) return;
    const search = (key: string) => nav.current?.querySelector<HTMLElement>(`[data-pestana="${key}"]`);
    const [origin, target] = [search(de), search(a)];
    const background = target?.querySelector("[data-fondo]");
    // Ancho 0: es la barra del otro tamaño de pantalla, que está oculta.
    if (!origin?.offsetWidth || !target?.offsetWidth || !background) return;
    const animation = background.animate(
      {
        transform: [
          `translateX(${origin.offsetLeft - target.offsetLeft}px) scaleX(${origin.offsetWidth / target.offsetWidth})`,
          "none",
        ],
      },
      { duration: DURATION, easing: EASE_OUT }
    );
    animation.currentTime = elapsed;
    return () => animation.cancel();
  }, [marked]);

  return (
    <nav ref={nav} aria-label="Principal" className={cn("relative isolate", className)}>
      {items.map((n) => {
        const on = n.key === marked;
        return (
          <AppLink
            key={n.key}
            href={n.href}
            data-pestana={n.key}
            aria-current={n.key === active ? "page" : undefined}
            onNavigate={() => setTouched(n.key)}
            className={cn(
              "relative flex items-center font-semibold select-none transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.97]",
              bar
                ? "group/pestana min-h-14 flex-1 flex-col justify-center gap-0.5 text-xs [-webkit-touch-callout:none]"
                : "h-11 rounded-lg px-3 text-sm",
              on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              !bar && !on && "hover:bg-card/60"
            )}
          >
            {bar ? (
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
              on && <span aria-hidden data-fondo="" className="absolute inset-0 -z-10 origin-left rounded-lg bg-card shadow-sm" />
            )}
            {n.label}
          </AppLink>
        );
      })}
    </nav>
  );
}
