import { apiError } from "./api-error";
import type { Quote } from "@/lib/types";

/**
 * Minimal client for the quote endpoints. Never throws: a network failure comes back as
 * `offline` and an HTTP error as the message the API sent (or `fallback`).
 */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; offline: boolean; error: string };

export const OFFLINE_ERROR = { title: "Sin conexión", detail: "Revisa tu internet e inténtalo otra vez." } as const;

async function request<T>(url: string, init: RequestInit, fallback: string): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, init);
    if (!res.ok) return { ok: false, offline: false, error: await apiError(res, fallback) };
    // DELETE and other bodies may be empty: `data` is then null.
    const data = (await res.json().catch(() => null)) as T;
    return { ok: true, data };
  } catch {
    return { ok: false, offline: true, error: OFFLINE_ERROR.detail };
  }
}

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

/** DELETE /api/quotes/[id]. */
export function deleteQuote(id: Quote["id"], fallback = "Inténtalo otra vez."): Promise<ApiResult<null>> {
  return request(`/api/quotes/${id}`, { method: "DELETE" }, fallback);
}
