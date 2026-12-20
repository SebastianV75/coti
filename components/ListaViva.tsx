"use client";

import { useEffect, useState } from "react";
import { mix, type View } from "@/lib/client/movimiento";
import { cn } from "@/lib/utils";

/** Lo que tarda en cerrarse una fila que se quitó. */
const EXIT_MS = 200;

/**
 * Lista cuyas filas se abren al agregarse y se cierran al quitarse, en vez de aparecer y
 * desaparecer de golpe. Es solo presentación: quien la usa cambia `items` de inmediato y la
 * fila quitada se queda dibujada, inerte, lo que dura la animación. Las filas con las que se
 * abre la página no se animan.
 */
export default function AnimatedList<T>({
  items,
  getKey,
  row,
  propsOf,
  ...props
}: Omit<React.ComponentProps<"ul">, "children"> & {
  items: T[];
  getKey: (item: T) => string;
  row: (item: T) => React.ReactNode;
  /** Atributos del <li> de cada elemento. */
  propsOf?: (item: T) => Record<`data-${string}`, string | undefined>;
}) {
  const [priors, setPriors] = useState(items);
  const [views, setViews] = useState<View<T>[]>(() =>
    items.map((item) => ({ key: getKey(item), item, newQuote: false, exits: false }))
  );
  if (items !== priors) {
    setPriors(items);
    setViews(mix(views, items, getKey));
  }

  useEffect(() => {
    if (!views.some((v) => v.exits)) return;
    const t = setTimeout(() => setViews((vs) => vs.filter((v) => !v.exits)), EXIT_MS);
    return () => clearTimeout(t);
  }, [views]);

  return (
    <ul {...props}>
      {views.map((v) => (
        <li
          key={v.key}
          inert={v.exits || undefined}
          {...propsOf?.(v.item)}
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
            v.exits ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]",
            v.newQuote && "starting:grid-rows-[0fr] starting:opacity-0"
          )}
        >
          <div className="min-h-0 min-w-0 overflow-hidden">{row(v.item)}</div>
        </li>
      ))}
    </ul>
  );
}
