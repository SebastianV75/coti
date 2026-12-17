"use client";

import { useEffect, useState } from "react";
import { mezclar, type Vista } from "@/lib/client/movimiento";
import { cn } from "@/lib/utils";

/** Lo que tarda en cerrarse una fila que se quitó. */
const SALIDA_MS = 200;

/**
 * Lista cuyas filas se abren al agregarse y se cierran al quitarse, en vez de aparecer y
 * desaparecer de golpe. Es solo presentación: quien la usa cambia `items` de inmediato y la
 * fila quitada se queda dibujada, inerte, lo que dura la animación. Las filas con las que se
 * abre la página no se animan.
 */
export default function ListaViva<T>({
  items,
  clave,
  fila,
  propsDe,
  ...props
}: Omit<React.ComponentProps<"ul">, "children"> & {
  items: T[];
  clave: (item: T) => string;
  fila: (item: T) => React.ReactNode;
  /** Atributos del <li> de cada elemento. */
  propsDe?: (item: T) => Record<`data-${string}`, string | undefined>;
}) {
  const [previos, setPrevios] = useState(items);
  const [vistas, setVistas] = useState<Vista<T>[]>(() =>
    items.map((item) => ({ key: clave(item), item, nueva: false, sale: false }))
  );
  if (items !== previos) {
    setPrevios(items);
    setVistas(mezclar(vistas, items, clave));
  }

  useEffect(() => {
    if (!vistas.some((v) => v.sale)) return;
    const t = setTimeout(() => setVistas((vs) => vs.filter((v) => !v.sale)), SALIDA_MS);
    return () => clearTimeout(t);
  }, [vistas]);

  return (
    <ul {...props}>
      {vistas.map((v) => (
        <li
          key={v.key}
          inert={v.sale || undefined}
          {...propsDe?.(v.item)}
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
            v.sale ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]",
            v.nueva && "starting:grid-rows-[0fr] starting:opacity-0"
          )}
        >
          <div className="min-h-0 min-w-0 overflow-hidden">{fila(v.item)}</div>
        </li>
      ))}
    </ul>
  );
}
