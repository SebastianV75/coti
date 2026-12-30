import { EXTRA_CONCEPT_MAX, EXTRA_TOTAL_MAX, MAX_EXTRAS } from "../human/numeros";
import { splitIva } from "./discount";
import { AppError } from "./errors";
import { longDate, money2, round2 } from "./format";
import { cleanText } from "./security/sanitize-read";
import type { Quote, QuoteExtra, QuoteStatus } from "./types";

/**
 * Work added to a quote that was already accepted ("extras"). The quote stays as the client accepted it; each extra has
 * its own price and is accepted on its own, by the client in their link or by the owner when they were told in person.
 */

export { EXTRA_CONCEPT_MAX, EXTRA_TOTAL_MAX, MAX_EXTRAS };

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
  return isAccepted(extraState(e));
}

const isAccepted = (state: ExtraState) => state === "client" || state === "verbal";

/** How an extra was left, for the notice after a change. It is told from what the server answers: the page can be old. */
export const LEFT_AS: Record<ExtraState, string> = {
  pending: "Quedó sin respuesta y la cotización ya no admite extras",
  client: "Tu cliente ya lo aceptó en su link",
  verbal: "Quedó aceptado de palabra",
  cancelled: "Cancelaste el extra",
  removed: "Quitaste el extra",
};

/** What an extra shows: to the client in their link and in the PDF, and to the owner on the quote. `date` is of its state, already written out. */
export type ClientExtra = Pick<QuoteExtra, "id" | "number" | "concept" | "total"> & {
  state: Exclude<ExtraState, "removed">;
  date: string;
};

/**
 * The extras for the client, with only what is shown to them. A removed one never comes out. The date is written here
 * because in the browser it could come out in another time zone.
 */
export function extrasForClient(extras: readonly QuoteExtra[]): ClientExtra[] {
  return extras.flatMap((e) => {
    const state = extraState(e);
    if (state === "removed") return [];
    const at = { pending: e.createdAt, client: e.clientAcceptedAt, verbal: e.verballyAcceptedAt, cancelled: e.cancelledAt }[state];
    return [{ id: e.id, number: e.number, concept: e.concept, total: e.total, state, date: longDate(at ?? "") }];
  });
}

export const acceptedExtras = (extras: readonly ClientExtra[]) => extras.filter((e) => isAccepted(e.state));

/** The `extrasTotal` of these extras: an account that lists them takes it from here, so it always adds up. */
export const acceptedTotal = (extras: readonly ClientExtra[]) => round2(acceptedExtras(extras).reduce((sum, e) => sum + e.total, 0));

/** The quote as it would be with `amount` more in accepted extras (less, if negative). Its balance comes from `balanceOf`. */
export function withExtra<Q extends Pick<Quote, "extrasTotal">>(q: Q, amount: number): Q {
  return { ...q, extrasTotal: round2(q.extrasTotal + amount) };
}

/** What the owner has to know before asking for the balance or closing the job; null if every extra has its answer. */
export function unansweredText(numbers: readonly number[] = []): string | null {
  if (!numbers.length) return null;
  if (numbers.length === 1) return `El extra ${numbers[0]} sigue sin respuesta y no se suma.`;
  return `Los extras ${numbers.slice(0, -1).join(", ")} y ${numbers.at(-1)} siguen sin respuesta y no se suman.`;
}

/** The same, to go inside the question that closes the quote: after it they can no longer be accepted. */
export function beforeClosing(numbers: readonly number[] = []): string {
  const text = unansweredText(numbers);
  return text ? ` ${text} Después tu cliente ya no ${numbers.length === 1 ? "lo" : "los"} podrá aceptar.` : "";
}

/** What happened to the extras, for the history of the quote. A mark of the owner is never told as the client's answer. */
export function extraEvents(extras: readonly QuoteExtra[]): { at: string; text: string }[] {
  return extras.flatMap((e) => [
    { at: e.createdAt, text: `Agregaste el extra ${e.number}: ${e.concept}, ${money2(e.total)}` },
    ...(e.verballyAcceptedAt ? [{ at: e.verballyAcceptedAt, text: `Marcaste que te dijo que sí al extra ${e.number}` }] : []),
    ...(e.clientAcceptedAt ? [{ at: e.clientAcceptedAt, text: `Tu cliente aceptó el extra ${e.number} desde su link` }] : []),
    ...(e.cancelledAt ? [{ at: e.cancelledAt, text: `Cancelaste el extra ${e.number}` }] : []),
  ]);
}

/** The concept as it is saved: what is pasted can bring invisible characters. */
export const cleanConcept = (concept: string) => cleanText(concept, Number.MAX_SAFE_INTEGER);

/**
 * The extra as it is saved. The owner writes what the client pays, with IVA, as in a discount. Throws AppError 400 if
 * the concept or the amount cannot be used.
 */
export function newExtra(input: { concept: string; total: number }): Pick<QuoteExtra, "concept" | "base" | "iva" | "total"> {
  const concept = cleanConcept(input.concept);
  if (!concept) throw new AppError("Escribe qué es el extra.", 400);
  if (concept.length > EXTRA_CONCEPT_MAX) throw new AppError(`El concepto no puede pasar de ${EXTRA_CONCEPT_MAX} caracteres.`, 400);
  const total = round2(input.total);
  if (!(total > 0)) throw new AppError("El monto debe ser mayor que cero.", 400);
  if (total > EXTRA_TOTAL_MAX) throw new AppError(`El monto no puede pasar de $${EXTRA_TOTAL_MAX.toLocaleString("es-MX")}.`, 400);
  return { concept, ...splitIva(total), total };
}
