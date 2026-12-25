import { track } from "@/lib/client/analytics";
import { OFFLINE_ERROR, patchQuote } from "@/lib/client/api";
import type { Quote } from "@/lib/types";

/**
 * "Ya recibí el saldo", with the balance the owner was asked about: the server does not close the quote if it is another
 * one by now. Answers like `changeStatus` (lib/client/send.ts).
 */
export async function balanceReceived(
  id: Quote["id"],
  balance: number
): Promise<{ ok: true } | { ok: false; title: string; detail: string }> {
  const r = await patchQuote(id, { status: "closed", balance });
  if (r.ok) {
    track("quote_status_changed", { status: "closed" });
    return { ok: true };
  }
  return r.offline ? { ok: false, ...OFFLINE_ERROR } : { ok: false, title: "No se pudo guardar el cambio", detail: r.error };
}
