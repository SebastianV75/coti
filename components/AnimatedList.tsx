"use client";

import { useEffect, useState } from "react";
import { mix, type View } from "@/lib/client/motion";
import { cn } from "@/lib/utils";

/** How long a removed row takes to close. */
const EXIT_MS = 200;

/**
 * List whose rows open when added and close when removed, instead of appearing and
 * disappearing at once. It is presentation only: whoever uses it changes `items` immediately and the
 * removed row stays drawn, inert, for as long as the animation lasts. The rows the
 * page opens with are not animated.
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
  /** Attributes of each element's <li>. */
  propsOf?: (item: T) => Record<`data-${string}`, string | undefined>;
}) {
  const [priors, setPriors] = useState(items);
  const [views, setViews] = useState<View<T>[]>(() =>
    items.map((item) => ({ key: getKey(item), item, isNew: false, leaving: false }))
  );
  if (items !== priors) {
    setPriors(items);
    setViews(mix(views, items, getKey));
  }

  useEffect(() => {
    if (!views.some((v) => v.leaving)) return;
    const t = setTimeout(() => setViews((vs) => vs.filter((v) => !v.leaving)), EXIT_MS);
    return () => clearTimeout(t);
  }, [views]);

  return (
    <ul {...props}>
      {views.map((v) => (
        <li
          key={v.key}
          inert={v.leaving || undefined}
          {...propsOf?.(v.item)}
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
            v.leaving ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]",
            v.isNew && "starting:grid-rows-[0fr] starting:opacity-0"
          )}
        >
          {/* clip and not hidden: focusing a field while the row opens would scroll it out of its own box. */}
          <div className="min-h-0 min-w-0 overflow-clip">{row(v.item)}</div>
        </li>
      ))}
    </ul>
  );
}
