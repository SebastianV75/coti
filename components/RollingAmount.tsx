"use client";

import { useState } from "react";
import { money2 } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * An amount in pesos that changes while the screen is open: each digit rolls to the new one and the
 * amount is tinted for a moment. On page open nothing moves. The drawn digits are CSS (`roll-digit`):
 * screen readers get the whole amount as a single text.
 */
export default function RollingAmount({ value, className }: { value: number; className?: string }) {
  const [seen, setSeen] = useState(value);
  const [changes, setChanges] = useState(0);
  if (value !== seen) {
    setSeen(value);
    setChanges(changes + 1);
  }
  const text = money2(value);
  return (
    <span className={cn("relative isolate inline-block max-w-full", className)}>
      {changes > 0 && (
        <span key={changes} aria-hidden className="animate-flash absolute -inset-x-1.5 -inset-y-0.5 -z-10 rounded-md" />
      )}
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {/* Keyed from the right: units stay units when the amount gains or loses digits. */}
        {[...text].map((c, i) =>
          /\d/.test(c) ? (
            <span key={`d${text.length - i}`} className="roll-digit" style={{ "--digit": c } as React.CSSProperties} />
          ) : (
            <span key={`s${text.length - i}`} data-char={c} className="before:content-[attr(data-char)]" />
          )
        )}
      </span>
    </span>
  );
}
