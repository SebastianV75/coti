"use client";

import { useEffect, useState } from "react";
import { money2 } from "@/lib/format";
import { Button } from "@/components/ui/button";

/**
 * The total and the way to the accept button while that button is further down: with several concepts it is two
 * screens down. It does not accept by itself, so the client goes past the deposit and what is left to confirm.
 */
export default function AcceptBar({ total, target }: { total: number; target: React.RefObject<HTMLButtonElement | null> }) {
  const [away, setAway] = useState(false);

  useEffect(() => {
    const button = target.current;
    if (!button) return;
    // What is above the screen counts as seen: the bar is only for a button that is still further down.
    const observer = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting), { rootMargin: "100000px 0px 0px 0px" });
    observer.observe(button);
    return () => observer.disconnect();
  }, [target]);

  const goToAccept = () => {
    const button = target.current;
    if (!button) return;
    button.focus({ preventScroll: true });
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    button.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
  };

  if (!away) return null;
  return (
    <div
      data-slot="sticky-bar"
      data-any-width
      className="fixed inset-x-0 bottom-0 z-20 animate-rise border-t bg-card/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-6px_16px_-12px_rgb(0_0_0/0.25)] backdrop-blur-sm"
    >
      <div className="mx-auto flex w-full max-w-[420px] flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="flex flex-col whitespace-nowrap">
          <span className="type-micro text-muted-foreground">Total con IVA</span>
          <span className="type-heading tnum">{money2(total)}</span>
        </p>
        <Button type="button" className="shrink-0 max-[359px]:px-4" onClick={goToAccept}>
          Revisar y aceptar
        </Button>
      </div>
    </div>
  );
}
