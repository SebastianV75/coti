"use client";

import { useEffect, useState } from "react";
import { money2 } from "@/lib/format";
import type { Quote, QuoteStatus } from "@/lib/types";
import { track } from "./analytics";
import { apiError } from "./api-error";

/**
 * What the screens that send the quote by WhatsApp share (the quote and the
 * ticket of /nueva): the payment link, the message and the status change on sending it.
 */

/**
 * Origin of the app to build absolute links. It is read after mounting: reading it during
 * render makes the server HTML and the browser HTML mismatch (hydration error).
 */
export function useOrigin(): string {
  const [origin, setOrigin] = useState("https://coti.mx");
  useEffect(() => setOrigin(window.location.origin), []);
  return origin;
}

/**
 * Whether to offer the system share sheet: only on touch screens that have it. On a computer,
 * copying the link is what people expect. Read after mounting, like `useOrigin`.
 */
export function useCanShare(): boolean {
  const [can, setCan] = useState(false);
  useEffect(() => setCan(typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches), []);
  return can;
}

/**
 * Opens the system share sheet. "cancelled" when the person closes it (not an error: nothing is
 * announced); "failed" when the browser refused, so the caller falls back to copying.
 */
export async function share(data: ShareData): Promise<"shared" | "cancelled" | "failed"> {
  try {
    await navigator.share(data);
    return "shared";
  } catch (e) {
    return (e as { name?: string } | null)?.name === "AbortError" ? "cancelled" : "failed";
  }
}

export const paymentLink = (origin: string, id: Quote["id"]) => `${origin}/pagar/${id}`;

/** The message the quote is sent with the first time. */
export function quoteMessage(q: Pick<Quote, "message" | "folio" | "total" | "deposit">, payUrl: string): string {
  return `${q.message}\n\nAquí está la cotización ${q.folio}: ${payUrl}\n\nTotal ${money2(q.total)} · Anticipo ${money2(
    q.deposit
  )}`;
}

/** Changes the status on the server. Never throws: it returns the error message to show it. */
export async function changeStatus(
  id: Quote["id"],
  status: QuoteStatus
): Promise<{ ok: true } | { ok: false; title: string; detail: string }> {
  try {
    const res = await fetch(`/api/quotes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      track("quote_status_changed", { status });
      return { ok: true };
    }
    return { ok: false, title: "No se pudo guardar el cambio", detail: await apiError(res, "Inténtalo otra vez.") };
  } catch {
    return { ok: false, title: "Sin conexión", detail: "Revisa tu internet e inténtalo otra vez." };
  }
}
