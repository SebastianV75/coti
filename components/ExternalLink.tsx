"use client";

import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

/** How long a link shows that it is opening. The browser does not say when the other tab is ready. */
const OPENING_MS = 1000;

export function useOpening() {
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (!opening) return;
    const t = setTimeout(() => setOpening(false), OPENING_MS);
    return () => clearTimeout(t);
  }, [opening]);
  return { opening, start: () => setOpening(true) };
}

/**
 * Link that opens another app or tab (WhatsApp, the PDF). Its icon turns into a spinner on tap and,
 * meanwhile, a second tap does not open it twice. `state` shares that wait with the link that
 * takes its place.
 */
export default function ExternalLink({
  icon,
  state,
  onClick,
  children,
  ...props
}: Omit<React.ComponentProps<"a">, "target" | "rel"> & { icon: React.ReactNode; state?: ReturnType<typeof useOpening> }) {
  const own = useOpening();
  const { opening, start } = state ?? own;
  return (
    <a
      target="_blank"
      rel="noreferrer"
      aria-busy={opening || undefined}
      {...props}
      onClick={(e) => {
        if (opening) return e.preventDefault();
        start();
        onClick?.(e);
      }}
    >
      <span className="grid shrink-0 place-items-center">
        <span
          className={cn(
            "col-start-1 row-start-1 flex transition-[opacity,scale] duration-200 ease-out",
            opening && "scale-50 opacity-0"
          )}
        >
          {icon}
        </span>
        {opening && (
          <Spinner aria-hidden className="col-start-1 row-start-1 transition-opacity duration-200 ease-out starting:opacity-0" />
        )}
      </span>
      {children}
    </a>
  );
}
