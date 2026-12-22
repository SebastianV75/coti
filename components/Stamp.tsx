"use client";

import { useState } from "react";
import type { QuoteStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

/* Only the statuses that close or commit something carry a stamp. */
const STAMP: Partial<Record<QuoteStatus, { text: string; tone: string }>> = {
  accepted: { text: "Aceptada", tone: "text-info" },
  deposit_paid: { text: "Anticipo confirmado", tone: "text-success" },
  finished: { text: "Terminado", tone: "text-info" },
  closed: { text: "Pagada", tone: "text-success" },
  lost: { text: "Perdida", tone: "text-destructive" },
};

/**
 * Rubber stamp on the quote's ticket. It is decorative (the status is already
 * in the heading). It only strikes when the status changes with the screen open.
 */
export default function Stamp({ status, className }: { status: QuoteStatus; className?: string }) {
  const [initial] = useState(status);
  const stamp = STAMP[status];
  if (!stamp) return null;
  return (
    <span
      key={status}
      aria-hidden
      data-stamp={stamp.text}
      className={cn("stamp", stamp.tone, status !== initial && "animate-stamp", className)}
    />
  );
}
