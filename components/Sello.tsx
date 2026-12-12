"use client";

import { useState } from "react";
import type { QuoteStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

/* Solo los estados que cierran o comprometen algo llevan sello. */
const SELLO: Partial<Record<QuoteStatus, { texto: string; tono: string }>> = {
  aceptada: { texto: "Aceptada", tono: "text-info" },
  anticipo_pagado: { texto: "Anticipo pagado", tono: "text-success" },
  perdida: { texto: "Perdida", tono: "text-destructive" },
};

/**
 * Sello de goma sobre el ticket de la cotización. Es decorativo (el estado ya está
 * en el encabezado). Solo golpea cuando el estado cambia con la pantalla abierta.
 */
export default function Sello({ status, className }: { status: QuoteStatus; className?: string }) {
  const [inicial] = useState(status);
  const sello = SELLO[status];
  if (!sello) return null;
  return (
    <span
      key={status}
      aria-hidden
      data-sello={sello.texto}
      className={cn("sello", sello.tono, status !== inicial && "animate-stamp", className)}
    />
  );
}
