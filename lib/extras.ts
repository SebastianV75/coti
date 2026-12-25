import { splitIva } from "./discount";
import { AppError } from "./errors";
import { round2 } from "./format";
import type { QuoteExtra, QuoteStatus } from "./types";

/**
 * Work added to a quote that was already accepted ("extras"). The quote stays as the client accepted it; each extra has
 * its own price and is accepted on its own, by the client in their link or by the owner when they were told in person.
 */

export const EXTRA_CONCEPT_MAX = 120;
export const EXTRA_TOTAL_MAX = 1_000_000;
/** Far more than a job needs; it only stops a script from growing the quote without end. */
export const MAX_EXTRAS = 50;

/** Statuses in which one can be added or accepted: the client said yes and the job is not fully paid. */
const OPEN: readonly QuoteStatus[] = ["accepted", "deposit_paid", "finished"];
export const extrasOpen = (status: QuoteStatus) => OPEN.includes(status);

/** Statuses a quote can be in with an accepted extra: without the acceptance of the quote, it would hang from nothing. */
export const keepsExtras = (status: QuoteStatus) => extrasOpen(status) || status === "closed";

/**
 * `client`: accepted in their link, also when the owner had marked it before. `verbal`: only the owner says so.
 * `removed`: taken back before anyone accepted it, so nobody has to see it again.
 */
export type ExtraState = "pending" | "client" | "verbal" | "cancelled" | "removed";

export function extraState(e: Pick<QuoteExtra, "clientAcceptedAt" | "verballyAcceptedAt" | "cancelledAt">): ExtraState {
  const accepted = e.clientAcceptedAt ? "client" : e.verballyAcceptedAt ? "verbal" : null;
  if (e.cancelledAt) return accepted ? "cancelled" : "removed";
  return accepted ?? "pending";
}

/** Accepted and not cancelled: the only ones the client pays. `acceptedExtras` in lib/quote-store.ts adds them up in SQL. */
export function countsInBalance(e: Parameters<typeof extraState>[0]): boolean {
  const state = extraState(e);
  return state === "client" || state === "verbal";
}

/**
 * The extra as it is saved. The owner writes what the client pays, with IVA, as in a discount. Throws AppError 400 if
 * the concept or the amount cannot be used.
 */
export function newExtra(input: { concept: string; total: number }): Pick<QuoteExtra, "concept" | "base" | "iva" | "total"> {
  const concept = input.concept.trim().replace(/\s+/g, " ");
  if (!concept) throw new AppError("Escribe qué es el extra.", 400);
  if (concept.length > EXTRA_CONCEPT_MAX) throw new AppError(`El concepto no puede pasar de ${EXTRA_CONCEPT_MAX} caracteres.`, 400);
  const total = round2(input.total);
  if (!(total > 0)) throw new AppError("El monto debe ser mayor que cero.", 400);
  if (total > EXTRA_TOTAL_MAX) throw new AppError(`El monto no puede pasar de $${EXTRA_TOTAL_MAX.toLocaleString("es-MX")}.`, 400);
  return { concept, ...splitIva(total), total };
}
