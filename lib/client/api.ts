import { apiError } from "./api-error";
import type { ClientExtra } from "@/lib/extras";
import type { ExtraAction } from "@/lib/schemas";
import type { Quote, QuoteStatus } from "@/lib/types";

/**
 * Minimal client for the quote endpoints. Never throws: a network failure comes back as
 * `offline` and an HTTP error as the message the API sent (or `fallback`).
 */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; offline: boolean; status?: number; error: string };

export const OFFLINE_ERROR = { title: "Sin conexión", detail: "Revisa tu internet e inténtalo otra vez." } as const;

async function request<T>(url: string, init: RequestInit, fallback: string): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, init);
    if (!res.ok) return { ok: false, offline: false, status: res.status, error: await apiError(res, fallback) };
    // DELETE and other bodies may be empty: `data` is then null.
    const data = (await res.json().catch(() => null)) as T;
    return { ok: true, data };
  } catch {
    return { ok: false, offline: true, error: OFFLINE_ERROR.detail };
  }
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** PATCH /api/quotes/[id]: one change at a time (status, renew, deposit, client, line items...). */
export function patchQuote(id: Quote["id"], body: unknown, fallback = "Inténtalo otra vez."): Promise<ApiResult<{ quote: Quote } | null>> {
  return request(
    `/api/quotes/${id}`,
    // keepalive: "Enviar por WhatsApp" saves while the phone switches apps, and without it the browser may drop the
    // request. The client would then hold a link to a draft they cannot accept.
    { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true },
    fallback
  );
}

/** POST /api/quotes/[id]/duplicate. The same `key` never creates two copies, so it can be retried. */
export function duplicateQuote(id: Quote["id"], key: string): Promise<ApiResult<{ quote: Quote } | null>> {
  return request(`/api/quotes/${id}/duplicate`, { method: "POST", headers: { "Idempotency-Key": key } }, "Inténtalo otra vez.");
}

/** POST /api/quotes/[id]/extras. The same `id` never saves two extras, so it can be retried. */
export function createExtra(
  quoteId: Quote["id"],
  body: { id: string; concept: string; total: number }
): Promise<ApiResult<{ extra: ClientExtra; status: QuoteStatus } | null>> {
  return request(`/api/quotes/${quoteId}/extras`, json("POST", body), "No se pudo guardar. Inténtalo otra vez.");
}

/** PATCH /api/quotes/[id]/extras/[extra]. Doing the same twice changes nothing. A removed one comes back as null. */
export function changeExtra(quoteId: Quote["id"], id: ClientExtra["id"], action: ExtraAction): Promise<ApiResult<{ extra: ClientExtra | null } | null>> {
  return request(`/api/quotes/${quoteId}/extras/${id}`, json("PATCH", { action }), "Inténtalo otra vez.");
}

/** DELETE /api/quotes/[id]. */
export function deleteQuote(id: Quote["id"], fallback = "Inténtalo otra vez."): Promise<ApiResult<null>> {
  return request(`/api/quotes/${id}`, { method: "DELETE" }, fallback);
}
