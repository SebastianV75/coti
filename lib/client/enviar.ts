"use client";

import { useEffect, useState } from "react";
import { money2 } from "@/lib/format";
import type { Quote, QuoteStatus } from "@/lib/types";
import { registrar } from "./analitica";
import { apiError } from "./api-error";

/**
 * Lo que comparten las pantallas que mandan la cotización por WhatsApp (la cotización y el
 * ticket de /nueva): el link de pago, el mensaje y el cambio de estado al mandarla.
 */

/**
 * Origen de la app para armar links absolutos. Se lee después de montar: leerlo durante el
 * render hace que el HTML del servidor y el del navegador no coincidan (error de hidratación).
 */
export function useOrigin(): string {
  const [origin, setOrigin] = useState("https://coti.mx");
  useEffect(() => setOrigin(window.location.origin), []);
  return origin;
}

export const linkDePago = (origin: string, id: Quote["id"]) => `${origin}/pagar/${id}`;

/** El mensaje con el que se manda la cotización por primera vez. */
export function mensajeCotizacion(q: Pick<Quote, "mensaje" | "folio" | "total" | "anticipo">, payUrl: string): string {
  return `${q.mensaje}\n\nAquí está la cotización ${q.folio}: ${payUrl}\n\nTotal ${money2(q.total)} · Anticipo ${money2(
    q.anticipo
  )}`;
}

/** Cambia el estado en el servidor. Nunca lanza: devuelve el mensaje de error para mostrarlo. */
export async function cambiarEstado(
  id: Quote["id"],
  status: QuoteStatus
): Promise<{ ok: true } | { ok: false; titulo: string; detalle: string }> {
  try {
    const res = await fetch(`/api/quotes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      registrar("quote_status_changed", { status });
      return { ok: true };
    }
    return { ok: false, titulo: "No se pudo guardar el cambio", detalle: await apiError(res, "Inténtalo otra vez.") };
  } catch {
    return { ok: false, titulo: "Sin conexión", detalle: "Revisa tu internet e inténtalo otra vez." };
  }
}
