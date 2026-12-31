import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, type Executor } from "./db/client";
import { quoteExtras, quotes } from "./db/schema";
import { AppError } from "./errors";
import { acceptedTotal, extrasForClient, extrasOpen, extraState, MAX_EXTRAS, newExtra, type ClientExtra } from "./extras";
import { addEvent, balanceOf } from "./job-progress";
import type { Business } from "./business-store";
import { aQuote, belongsTo, getPublicQuoteWithBusiness, lockQuote, savableText } from "./quote-store";
import type { Quote, QuoteExtra } from "./types";

/**
 * Extras in Postgres (rules in lib/extras.ts). All functions require the business: an extra of another business behaves
 * as if it did not exist. The client's link knows the business from its quote (`getPublicQuote`).
 *
 * Every change locks the quote first, like the ones of lib/quote-store.ts: accepting an extra, marking the balance as
 * received and undoing the acceptance of the quote wait for each other.
 */

type Row = typeof quoteExtras.$inferSelect;

export type ChangedExtra =
  /** `quote` already counts the change. `changed` is false when it was done before: nobody is told twice. */
  | { ok: true; changed: boolean; extra: QuoteExtra; quote: Quote }
  | {
      ok: false;
      /**
       * `invalid`: the quote is not accepted, or it is already paid in full (`from` is its status).
       * `change`: the extra is not what the screen showed; it has to be read again.
       */
      reason: "not_found" | "invalid" | "change";
      from?: Quote["status"];
    };

function anExtra(r: Row): QuoteExtra {
  return {
    id: r.id,
    number: r.number,
    concept: r.concept,
    base: r.base,
    iva: r.iva,
    total: r.total,
    createdAt: r.createdAt.toISOString(),
    ...(r.clientAcceptedAt ? { clientAcceptedAt: r.clientAcceptedAt.toISOString() } : {}),
    ...(r.verballyAcceptedAt ? { verballyAcceptedAt: r.verballyAcceptedAt.toISOString() } : {}),
    ...(r.cancelledAt ? { cancelledAt: r.cancelledAt.toISOString() } : {}),
  };
}

/** Without the removed ones: nobody had accepted them. */
const listed = (rows: Row[]) => rows.map(anExtra).filter((e) => extraState(e) !== "removed");

/** The extras of a quote in order, cancelled ones included. Not the removed ones. */
export async function listExtras(businessId: string, quoteId: string): Promise<QuoteExtra[]> {
  const rows = await getDb()
    .select()
    .from(quoteExtras)
    .where(and(eq(quoteExtras.businessId, businessId), eq(quoteExtras.quoteId, quoteId)))
    .orderBy(asc(quoteExtras.number));
  return listed(rows);
}

/**
 * What the client's link and the PDF show: the quote, its business and its extras. They are read one after the other,
 * so the sum comes from the extras that are listed: if one is accepted in between, the account still adds up.
 */
export async function getClientQuote(id: string): Promise<{ quote: Quote; business: Business; extras: ClientExtra[] } | undefined> {
  const found = await getPublicQuoteWithBusiness(id);
  if (!found) return undefined;
  const extras = extrasForClient(await listExtras(found.business.id, id));
  return { ...found, quote: { ...found.quote, extrasTotal: acceptedTotal(extras) }, extras };
}

/**
 * The same for the owner's page: their quote and its extras, with the sum of the ones that are listed. It is one query,
 * so both are of the same moment: read one after the other, cancelling the last extra in between showed a finished job
 * with a balance of $0 to charge.
 */
export async function getQuoteWithExtras(businessId: string, id: string): Promise<{ quote: Quote; extras: QuoteExtra[] } | undefined> {
  const rows = await getDb()
    .select({ quote: quotes, extra: quoteExtras })
    .from(quotes)
    .leftJoin(quoteExtras, and(eq(quoteExtras.quoteId, quotes.id), eq(quoteExtras.businessId, quotes.businessId)))
    .where(belongsTo(businessId, id))
    .orderBy(asc(quoteExtras.number));
  if (!rows.length) return undefined;
  const extras = listed(rows.flatMap((r) => (r.extra ? [r.extra] : [])));
  return { quote: aQuote(rows[0].quote, acceptedTotal(extrasForClient(extras))), extras };
}

const thisOne = (quoteId: string, id: string) => and(eq(quoteExtras.quoteId, quoteId), eq(quoteExtras.id, id));

/** Adds an extra, still to be accepted. The same `id` with the same content is the same extra: a double tap saves one. */
export async function createExtra(
  businessId: string,
  quoteId: string,
  input: { id: string; concept: string; total: number }
): Promise<ChangedExtra> {
  const values = newExtra(savableText(input));
  return getDb().transaction(async (tx): Promise<ChangedExtra> => {
    const locked = await lockQuote(tx, belongsTo(businessId, quoteId));
    if (!locked) return { ok: false, reason: "not_found" };
    const { quote } = locked;
    const [saved] = await tx.select().from(quoteExtras).where(thisOne(quoteId, input.id));
    if (saved) {
      const same = saved.concept === values.concept && saved.total === values.total && !saved.cancelledAt;
      return same ? { ok: true, changed: false, extra: anExtra(saved), quote } : { ok: false, reason: "change" };
    }
    if (!extrasOpen(quote.status)) return { ok: false, reason: "invalid", from: quote.status };
    const [{ last }] = await tx
      .select({ last: sql<number>`coalesce(max(${quoteExtras.number}), 0)`.mapWith(Number) })
      .from(quoteExtras)
      .where(eq(quoteExtras.quoteId, quoteId));
    if (last >= MAX_EXTRAS) throw new AppError(`Una cotización lleva máximo ${MAX_EXTRAS} extras. Haz otra cotización para lo que falta.`, 400);
    const [row] = await tx
      .insert(quoteExtras)
      .values({ quoteId, id: input.id, businessId, number: last + 1, ...values, createdAt: new Date() })
      .returning();
    return { ok: true, changed: true, extra: anExtra(row), quote };
  });
}

type Dates = Partial<Pick<Row, "clientAcceptedAt" | "verballyAcceptedAt" | "cancelledAt">>;

/** Locks the quote, decides with its extra as it is now and saves the date. {} changes nothing: it was already done. */
async function changeExtra(
  businessId: string,
  quoteId: string,
  id: string,
  decide: (extra: QuoteExtra, quote: Quote, now: Date) => Dates | "invalid" | "change",
  after?: (tx: Executor, quote: Quote, now: Date) => Promise<void>
): Promise<ChangedExtra> {
  return getDb().transaction(async (tx): Promise<ChangedExtra> => {
    const locked = await lockQuote(tx, belongsTo(businessId, quoteId));
    const [row] = locked ? await tx.select().from(quoteExtras).where(thisOne(quoteId, id)) : [];
    if (!locked || !row) return { ok: false, reason: "not_found" };
    const now = new Date();
    const dates = decide(anExtra(row), locked.quote, now);
    if (typeof dates === "string") return { ok: false, reason: dates, from: locked.quote.status };
    if (!Object.keys(dates).length) return { ok: true, changed: false, extra: anExtra(row), quote: locked.quote };
    const [saved] = await tx.update(quoteExtras).set(dates).where(thisOne(quoteId, id)).returning();
    // It is ours already: read again only for the new sum of its extras.
    const quote = (await lockQuote(tx, belongsTo(businessId, quoteId)))!.quote;
    await after?.(tx, quote, now);
    return { ok: true, changed: true, extra: anExtra(saved), quote };
  });
}

/**
 * The client accepts it in their link. If the owner had marked it, it becomes the client's: both dates stay and it is
 * counted once. One that was removed or cancelled is not accepted: that page is old.
 *
 * `seenTotal` is the amount the client had on screen. The amount of an extra never changes, a wrong one is replaced by
 * another with its own id, so it always matches; it is compared with the quote locked so that nothing is ever accepted
 * for another amount, whatever changes in this file later.
 */
export function acceptExtraByClient(businessId: string, quoteId: string, id: string, seenTotal: number): Promise<ChangedExtra> {
  return changeExtra(businessId, quoteId, id, (extra, quote, now) => {
    if (extra.cancelledAt || extra.total !== seenTotal) return "change";
    if (extra.clientAcceptedAt) return {};
    return extrasOpen(quote.status) ? { clientAcceptedAt: now } : "invalid";
  });
}

/** "Me dijo que sí": the owner was told in person. If the client already accepted it, theirs is what counts. */
export function acceptExtraVerbally(businessId: string, quoteId: string, id: string): Promise<ChangedExtra> {
  return changeExtra(businessId, quoteId, id, (extra, quote, now) => {
    if (extra.cancelledAt) return "change";
    if (extra.clientAcceptedAt || extra.verballyAcceptedAt) return {};
    return extrasOpen(quote.status) ? { verballyAcceptedAt: now } : "invalid";
  });
}

/** Takes back one nobody accepted. If it was accepted a moment ago it stays: that one is cancelled, knowing it. */
export function removeExtra(businessId: string, quoteId: string, id: string): Promise<ChangedExtra> {
  return changeExtra(businessId, quoteId, id, (extra, _quote, now) => {
    const state = extraState(extra);
    if (state === "removed") return {};
    return state === "pending" ? { cancelledAt: now } : "change";
  });
}

/**
 * Cancels an accepted extra: it stays, with its date, and no longer counts. Not once the balance was received, because
 * that money included it: the owner corrects the balance first. A finished job left with nothing to pay is closed.
 */
export function cancelExtra(businessId: string, quoteId: string, id: string): Promise<ChangedExtra> {
  return changeExtra(
    businessId,
    quoteId,
    id,
    (extra, quote, now) => {
      const state = extraState(extra);
      if (state === "cancelled") return {};
      if (state === "pending" || state === "removed") return "change";
      return extrasOpen(quote.status) ? { cancelledAt: now } : "invalid";
    },
    async (tx, quote, now) => {
      if (quote.status !== "finished" || balanceOf(quote) > 0) return;
      const history = addEvent(quote, { at: now.toISOString(), status: "closed", from: "finished", extraCancelled: true });
      await tx.update(quotes).set({ status: "closed", closedAt: now, history }).where(belongsTo(businessId, quoteId));
      Object.assign(quote, { status: "closed", closedAt: now.toISOString(), history } satisfies Partial<Quote>);
    }
  );
}
