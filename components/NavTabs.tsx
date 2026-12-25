"use client";

import { useLayoutEffect, useRef, useState } from "react";
import AppLink from "@/components/AppLink";
import { RailTooltip } from "@/components/HoverTip";
import { EASE_OUT, reducedMotion } from "@/lib/client/motion";
import { clearQuoteListPlace } from "@/lib/client/quote-list-place";
import { cn } from "@/lib/utils";

const DURATION = 220;

/**
 * Tab change in progress. It lives outside the component: the background starts sliding on
 * tap, and if the new page arrives before it finishes, its bar follows it from where it was.
 */
let change: { from?: string; to?: string; start: number } = { start: 0 };

/**
 * The app's sections. The tapped one is marked immediately, without waiting for its page to arrive.
 * `bar`: the phone's bottom bar, with the icon above the name, within reach of the thumb.
 * `vertical`: the list in the desktop sidebar, one section per row with its icon.
 */
export default function NavTabs({
  items,
  active,
  bar = false,
  vertical = false,
  className,
}: {
  items: {
    key: string;
    href: string;
    label: string;
    icon?: React.ReactNode;
    /** Name in the phone's bar, where five fit; `label` is still what the screen reader says. */
    short?: string;
    /** Not a section but what is done most: a solid ink button among them. */
    action?: boolean;
  }[];
  active?: string;
  bar?: boolean;
  vertical?: boolean;
  className?: string;
}) {
  const [touched, setTouched] = useState<string | null>(null);
  const marked = touched ?? active;
  const nav = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (change.to !== marked) change = { from: change.to, to: marked, start: performance.now() };
    const { from, to, start } = change;
    const elapsed = performance.now() - start;
    if (!from || !to || elapsed >= DURATION || reducedMotion()) return;
    const search = (key: string) => nav.current?.querySelector<HTMLElement>(`[data-tab="${key}"]`);
    const [origin, target] = [search(from), search(to)];
    const background = target?.querySelector("[data-backdrop]");
    // Width 0: it is the bar of the other screen size, which is hidden.
    if (!origin?.offsetWidth || !target?.offsetWidth || !background) return;
    const animation = background.animate?.(
      {
        transform: [
          `translate(${origin.offsetLeft - target.offsetLeft}px, ${origin.offsetTop - target.offsetTop}px) scaleX(${origin.offsetWidth / target.offsetWidth})`,
          "none",
        ],
      },
      { duration: DURATION, easing: EASE_OUT }
    );
    if (!animation) return;
    animation.currentTime = elapsed;
    return () => animation.cancel();
  }, [marked]);

  return (
    <nav ref={nav} aria-label="Principal" className={cn("relative isolate", className)}>
      {items.map((n) => {
        const on = n.key === marked;
        const link = (
          <AppLink
            key={n.key}
            href={n.href}
            data-tab={n.key}
            aria-current={n.key === active ? "page" : undefined}
            aria-label={bar && n.short ? n.label : undefined}
            onClick={() => clearQuoteListPlace({ reset: n.href === "/" })}
            onNavigate={n.action ? undefined : () => setTouched(n.key)}
            className={cn(
              "relative flex items-center font-semibold select-none transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.97]",
              bar
                ? // With large text the name grows until five fit: the width of the screen sets the limit.
                  "group/tab min-h-14 min-w-0 flex-1 flex-col justify-center gap-0.5 text-[min(var(--text-xs),4.4vw)] leading-[1.4] [-webkit-touch-callout:none]"
                : vertical
                  ? "hit-44 h-10 gap-3 rounded-lg px-3 text-sm"
                  : "h-11 rounded-lg px-2 text-sm lg:px-3",
              on || n.action ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              !bar && !on && (vertical ? "hover:bg-muted" : "hover:bg-card/60")
            )}
          >
            {bar ? (
              /* The background goes behind the icon, like a chip: it shows with the thumb over the name. */
              <span className={cn("relative isolate flex h-8 w-full max-w-14 items-center justify-center", n.action && "max-w-12 rounded-lg bg-inverse text-inverse-foreground")}>
                {on && (
                  <span aria-hidden data-backdrop="" className="absolute inset-0 -z-10 rounded-full bg-primary-soft" />
                )}
                <span aria-hidden className={cn("[&_svg]:size-[22px]", on && "text-primary-soft-foreground")}>
                  {n.icon}
                </span>
              </span>
            ) : (
              <>
                {on && <span aria-hidden data-backdrop="" className="absolute inset-0 -z-10 origin-left rounded-lg bg-card shadow-sm" />}
                {vertical && (
                  <span aria-hidden className={cn("flex [&_svg]:size-[18px]", on && "text-primary-text")}>
                    {n.icon}
                  </span>
                )}
              </>
            )}
            {vertical ? <span data-rail-hidden="">{n.label}</span> : bar ? (n.short ?? n.label) : n.label}
          </AppLink>
        );
        return vertical ? (
          <RailTooltip key={n.key} text={n.label}>
            {link}
          </RailTooltip>
        ) : (
          link
        );
      })}
    </nav>
  );
}
