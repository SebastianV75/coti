"use client";

import { useState } from "react";
import type { QuoteStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

/* Solo los estados que cierran o comprometen algo llevan sello. */
const STAMP: Partial<Record<QuoteStatus, { text: string; tone: string }>> = {
  accepted: { text: "Aceptada", tone: "text-info" },
  deposit_paid: { text: "Anticipo pagado", tone: "text-success" },
  lost: { text: "Perdida", tone: "text-destructive" },
};

/**
 * Sello de goma sobre el ticket de la cotización. Es decorativo (el estado ya está
 * en el encabezado). Solo golpea cuando el estado cambia con la pantalla abierta.
 */
export default function Stamp({ status, className }: { status: QuoteStatus; className?: string }) {
  const [initial] = useState(status);
  const stamp = STAMP[status];
  if (!stamp) return null;
  return (
    <span
      key={status}
      aria-hidden
      data-sello={stamp.text}
      className={cn("sello", stamp.tone, status !== initial && "animate-stamp", className)}
    />
  );
}
