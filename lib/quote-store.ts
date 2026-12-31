import { createHash } from "node:crypto";
import { and, desc, eq, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { calculateDeposit } from "./deposit";
import { termsOf } from "./business";
import { toBusiness, type Business } from "./business-store";
import { INCOMPLETE_STATUSES, removeMissing } from "./client-details";
import { MAX_PREVIOUS_QUOTES, previousClients, type PreviousClient } from "./previous-clients";
import { standardMessage } from "./pricing";
import { getDb, type Executor } from "./db/client";
import { quotes, quoteExtras, businesses } from "./db/schema";
import { applyDetails, detailsConflict } from "./edit-details";
import { applyPrices, editableLineItems } from "./edit-line-items";
import { AppError } from "./errors";
import { keepsExtras } from "./extras";
import { folioOf } from "./folio";
import { forClient } from "./profit";
import { money2, round2 } from "./format";
import { VISIT_WINDOW_MS } from "./quote-views";
import type { QuoteSummary } from "./quote-summary";
import type { EditQuoteBody } from "./schemas";
import { FOLLOW_UP_DAYS, FOLLOW_UP_DAYS_ACCEPTED, FOLLOW_UP_DAYS_BALANCE, FOLLOW_UP_STATUSES, isOverdue, addDays, alreadyExpired } from "./follow-up";
import { addEvent, balanceOf, depositIn, statusOnFinish, undoStep } from "./job-progress";
import { statusOnReopen, type DepositRule, type Terms, type PriceEntry, type Quote, type NewQuoteInput } from "./types";

/**
 * Quotes in Postgres. All functions require the business: another business's quote
 * behaves as if it did not exist. The exception is `getPublicQuote`, for the client's
 * link, where the id (a random UUID) is the permission.
 */

type Row = typeof quotes.$inferSelect;

export type { NewQuoteInput };

export type ChangedValue =
  | { ok: true; quote: Quote }
  /** `extras`: it has accepted extras, which are cancelled first. `balance`: it is no longer the one the owner saw; `balance` is today's. */
  | { ok: false; reason: "not_found" | "invalid" | "no_concepts" | "change" | "extras"; from?: Quote["status"] }
  | { ok: false; reason: "balance"; balance: number; from?: Quote["status"] };

/** A draft has no visits to show, and a null count means nobody was counting when it was sent. */
function viewsOf(f: Pick<Row, "status" | "viewCount" | "firstViewedAt" | "lastViewedAt">): Pick<Quote, "views"> {
  if (f.status === "draft" || f.viewCount === null) return {};
  return {
    views: {
      count: f.viewCount,
      ...(f.firstViewedAt ? { firstAt: f.firstViewedAt.toISOString() } : {}),
      ...(f.lastViewedAt ? { lastAt: f.lastViewedAt.toISOString() } : {}),
    },
  };
}

/**
 * While a deploy rolls out, the previous version can save new totals and leave the discount it does not know about. Its
 * totals have no discount, so that is what counts: what the client sees always adds up.
 */
function discountOf(f: Pick<Row, "subtotal" | "discount" | "discountRule" | "iva" | "total">): Pick<Quote, "discount" | "discountRule"> {
  if (!f.discountRule || round2(f.subtotal - f.discount + f.iva) !== f.total) return {};
  return { discount: f.discount, discountRule: f.discountRule };
}

/**
 * Sum of the accepted extras of the quote in the outer query: the same rule as `countsInBalance` (lib/extras.ts). The
 * outer column goes written out because Drizzle drops the table from the columns of a query with a single table.
 */
const acceptedExtras = sql<number>`(select coalesce(sum(e.total), 0) from ${quoteExtras} e where e.quote_id = "quotes"."id" and e.cancelled_at is null and (e.client_accepted_at is not null or e.verbally_accepted_at is not null))`.mapWith(Number);

/** Numbers of the extras nobody has answered, in order: the same rule as the state `pending` (lib/extras.ts). */
const pendingExtras = sql<number[]>`(select coalesce(json_agg(e.number order by e.number), '[]') from ${quoteExtras} e where e.quote_id = "quotes"."id" and e.cancelled_at is null and e.client_accepted_at is null and e.verbally_accepted_at is null)`;

/**
 * The same sum in its own query. With the quote locked it has to be this one: a `for update` that waited for its turn
 * reads the new quote, but its subqueries still see the extras from before the wait.
 */
async function extrasTotalOf(db: Executor, quoteId: string): Promise<number> {
  const [row] = await db.select({ extrasTotal: acceptedExtras }).from(quotes).where(eq(quotes.id, quoteId));
  return row?.extrasTotal ?? 0;
}

/** `extrasTotal` is asked for apart from the row: no reading of a quote can forget it. */
export function aQuote(f: Row, extrasTotal: number): Quote {
  return {
    id: f.id,
    folio: f.folio,
    createdAt: f.createdAt.toISOString(),
    status: f.status,
    client: f.client,
    job: f.job,
    items: f.items,
    subtotal: f.subtotal,
    ...discountOf(f),
    iva: f.iva,
    total: f.total,
    extrasTotal,
    deposit: f.deposit,
    depositRule: f.depositRule,
    ...(f.terms ? { terms: f.terms } : {}),
    transcript: f.transcript,
    message: f.message,
    steps: f.steps,
    ...(f.missing ? { missing: f.missing } : {}),
    followUpAt: f.followUpAt.toISOString(),
    ...(f.sentAt ? { sentAt: f.sentAt.toISOString() } : {}),
    ...(f.acceptedAt ? { acceptedAt: f.acceptedAt.toISOString() } : {}),
    ...(f.acceptedByClient ? { acceptedByClient: true } : {}),
    ...(f.paidAt ? { paidAt: f.paidAt.toISOString() } : {}),
    ...(f.startsOn ? { startsOn: f.startsOn } : {}),
    ...(f.finishedAt ? { finishedAt: f.finishedAt.toISOString() } : {}),
    ...(f.closedAt ? { closedAt: f.closedAt.toISOString() } : {}),
    ...(f.history ? { history: f.history } : {}),
    ...viewsOf(f),
    photos: f.photos,
    origin: f.origin,
  };
}

/**
 * Postgres does not store the null character or half an emoji (what a `slice` in the middle leaves).
 * A single one in the note or in the AI response would make the whole save fail.
 */
export function savableText<T>(v: T): T {
  if (typeof v === "string") return v.replace(/\u0000/g, "").replace(/\p{Surrogate}/gu, "") as T;
  if (Array.isArray(v)) return v.map(savableText) as T;
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, savableText(x)])) as T;
  }
  return v;
}

const toDate = (iso: string | undefined) => (iso ? new Date(iso) : null);

/**
 * Without the visits or the reported deposit: only `recordVisit`, `reportDeposit` and `withLock` write them, so
 * saving a change never puts back an old value.
 */
function toRow(q: Quote, businessId: string): typeof quotes.$inferInsert {
  const clean = savableText(q);
  return {
    id: clean.id,
    businessId,
    folio: clean.folio,
    status: clean.status,
    createdAt: new Date(clean.createdAt),
    sentAt: toDate(clean.sentAt),
    followUpAt: new Date(clean.followUpAt),
    acceptedAt: toDate(clean.acceptedAt),
    acceptedByClient: clean.acceptedByClient ?? false,
    paidAt: toDate(clean.paidAt),
    startsOn: clean.startsOn ?? null,
    finishedAt: toDate(clean.finishedAt),
    closedAt: toDate(clean.closedAt),
    history: clean.history ?? null,
    client: clean.client,
    job: clean.job,
    items: clean.items,
    steps: clean.steps,
    missing: clean.missing?.length ? clean.missing : null,
    subtotal: clean.subtotal,
    discount: clean.discountRule ? (clean.discount ?? 0) : 0,
    discountRule: clean.discountRule ?? null,
    iva: clean.iva,
    total: clean.total,
    deposit: clean.deposit,
    depositRule: clean.depositRule,
    terms: clean.terms ?? null,
    transcript: clean.transcript,
    message: clean.message,
    photos: clean.photos,
    origin: clean.origin,
  };
}

export const belongsTo = (businessId: string, id: string) => and(eq(quotes.businessId, businessId), eq(quotes.id, id));

/** Text of a key of a jsonb; empty if missing. */
const textOf = (column: AnyPgColumn, key: string) => sql<string>`coalesce(${column}->>${key}, '')`;

/**
 * The business's quotes for the dashboard and `GET /api/quotes`, newest to oldest.
 * Only the summary: the line items, the steps, the transcript and the message (two thirds
 * of each row) stay in the database.
 */
export async function listSummaries(businessId: string, defaultValidityDays?: number): Promise<QuoteSummary[]> {
  const validityExpr =
    defaultValidityDays !== undefined
      ? sql<number | null>`(${quotes.terms}->>'validityDays')::int`
      : sql<number>`coalesce((${quotes.terms}->>'validityDays')::int, (select ${businesses.validityDays} from ${businesses} where ${businesses.id} = ${quotes.businessId}))`;
  const rows = await getDb()
    .select({
      id: quotes.id,
      folio: quotes.folio,
      createdAt: quotes.createdAt,
      status: quotes.status,
      name: textOf(quotes.client, "name"),
      phone: textOf(quotes.client, "phone"),
      trade: textOf(quotes.job, "trade"),
      description: textOf(quotes.job, "description"),
      subtotal: quotes.subtotal,
      iva: quotes.iva,
      total: quotes.total,
      extrasTotal: acceptedExtras,
      pendingExtras,
      deposit: quotes.deposit,
      followUpAt: quotes.followUpAt,
      sentAt: quotes.sentAt,
      paidAt: quotes.paidAt,
      startsOn: quotes.startsOn,
      finishedAt: quotes.finishedAt,
      viewCount: quotes.viewCount,
      firstViewedAt: quotes.firstViewedAt,
      lastViewedAt: quotes.lastViewedAt,
      // The validity frozen when it was sent or, if there is no copy, the business's (as termsOf).
      validityDays: validityExpr,
    })
    .from(quotes)
    .where(eq(quotes.businessId, businessId))
    .orderBy(desc(quotes.createdAt));
  const now = new Date();
  return rows.map((f) => {
    const createdAt = f.createdAt.toISOString();
    const validity = f.validityDays == null ? (defaultValidityDays ?? 0) : Number(f.validityDays);
    return {
      id: f.id,
      folio: f.folio,
      createdAt,
      status: f.status,
      client: { name: f.name, phone: f.phone },
      job: { trade: f.trade, description: f.description },
      subtotal: f.subtotal,
      iva: f.iva,
      total: f.total,
      extrasTotal: f.extrasTotal,
      ...(f.pendingExtras.length ? { pendingExtras: f.pendingExtras } : {}),
      deposit: f.deposit,
      followUpAt: f.followUpAt.toISOString(),
      ...(f.sentAt ? { sentAt: f.sentAt.toISOString() } : {}),
      ...(f.paidAt ? { paidAt: f.paidAt.toISOString() } : {}),
      ...(f.startsOn ? { startsOn: f.startsOn } : {}),
      ...(f.finishedAt ? { finishedAt: f.finishedAt.toISOString() } : {}),
      ...viewsOf(f),
      ...(isOverdue(f.status, createdAt, validity, now) ? { overdue: true as const } : {}),
    };
  });
}

/**
 * Who this business has quoted before, to fill in the next quote. Only its own: the filter by
 * business is here and there is no other way to ask for them.
 */
export async function listPreviousClients(businessId: string): Promise<PreviousClient[]> {
  const rows = await getDb()
    .select({ client: quotes.client })
    .from(quotes)
    .where(eq(quotes.businessId, businessId))
    .orderBy(desc(quotes.createdAt))
    .limit(MAX_PREVIOUS_QUOTES);
  return previousClients(rows.map((r) => r.client));
}

export async function getQuote(businessId: string, id: string): Promise<Quote | undefined> {
  const [r] = await getDb().select({ row: quotes, extrasTotal: acceptedExtras }).from(quotes).where(belongsTo(businessId, id)).limit(1);
  return r && aQuote(r.row, r.extrasTotal);
}

/** For the client link, the PDF and its images: the id is enough. It also returns which business it belongs to. */
export async function getPublicQuote(id: string): Promise<{ quote: Quote; businessId: string } | undefined> {
  const [r] = await getDb().select({ row: quotes, extrasTotal: acceptedExtras }).from(quotes).where(eq(quotes.id, id)).limit(1);
  return r && { quote: aQuote(r.row, r.extrasTotal), businessId: r.row.businessId };
}

/** Public quote and its business in a single join (client page and PDF). */
export async function getPublicQuoteWithBusiness(id: string): Promise<{ quote: Quote; business: Business } | undefined> {
  const [row] = await getDb()
    .select({ quote: quotes, extrasTotal: acceptedExtras, business: businesses })
    .from(quotes)
    .innerJoin(businesses, eq(businesses.id, quotes.businessId))
    .where(eq(quotes.id, id))
    .limit(1);
  return row && { quote: aQuote(row.quote, row.extrasTotal), business: toBusiness(row.business) };
}

/** Minimal fields needed for Open Graph images, without reading line items, steps or transcript. */
export async function getPublicQuoteOg(
  id: string
): Promise<{ folio: string; businessName: string; clientName: string; total: number; extrasTotal: number; deposit: number } | undefined> {
  const [row] = await getDb()
    .select({
      folio: quotes.folio,
      businessName: businesses.name,
      clientName: textOf(quotes.client, "name"),
      total: quotes.total,
      extrasTotal: acceptedExtras,
      deposit: quotes.deposit,
    })
    .from(quotes)
    .innerJoin(businesses, eq(businesses.id, quotes.businessId))
    .where(eq(quotes.id, id))
    .limit(1);
  return row;
}

/** Saves the quote with the business's next folio. Two simultaneous ones never share a folio. */
export async function insertQuote(businessId: string, newQuote: NewQuoteInput): Promise<Quote> {
  return getDb().transaction(async (tx) => {
    const [n] = await tx
      .update(businesses)
      .set({ lastFolio: sql`${businesses.lastFolio} + 1` })
      .where(eq(businesses.id, businessId))
      .returning({ folio: businesses.lastFolio });
    if (!n) throw new Error(`Business ${businessId} does not exist`);
    const [f] = await tx
      .insert(quotes)
      .values({ ...toRow({ ...newQuote, folio: folioOf(n.folio), extrasTotal: 0 }, businessId), viewCount: newQuote.sentAt ? 0 : null })
      .returning();
    return aQuote(f, 0);
  });
}

/**
 * The quote, locked until the transaction ends, with the extras it has once locked. Everything that changes a quote or
 * its extras starts here, so none of those changes crosses with another.
 */
export async function lockQuote(tx: Executor, where: SQL | undefined): Promise<{ quote: Quote; businessId: string } | undefined> {
  const [f] = await tx.select().from(quotes).where(where).limit(1).for("update");
  return f && { quote: aQuote(f, await extrasTotalOf(tx, f.id)), businessId: f.businessId };
}

/**
 * Reads the locked quote, decides the change and saves it in a single transaction: between
 * checking the status and writing, no other change slips in. `applyChange` returns null if it does not apply.
 *
 * The terms are also frozen here: when it stops being a draft the quote keeps the ones
 * the business has at that moment, and if it goes back to draft it drops them.
 *
 * Every change of status is written down in the history; `undo` marks the ones that correct a step.
 */
async function withLock(
  where: ReturnType<typeof belongsTo>,
  applyChange: (q: Quote, terms: Terms, businessId: string) => Partial<Quote> | "no_concepts" | "change" | "balance" | null,
  { undo = false }: { undo?: boolean } = {}
): Promise<ChangedValue> {
  return getDb().transaction(async (tx: Executor) => {
    const locked = await lockQuote(tx, where);
    if (!locked) return { ok: false as const, reason: "not_found" as const };
    const { quote: current, businessId } = locked;
    // Non-draft quotes already have frozen terms; only drafts need the business's current terms.
    const terms = current.terms
      ? current.terms
      : termsOf(
          current,
          (
            await tx
              .select({ validityDays: businesses.validityDays, paymentTerms: businesses.paymentTerms, warranty: businesses.warranty })
              .from(businesses)
              .where(eq(businesses.id, businessId))
          )[0]
        );
    const changes = applyChange(current, terms, businessId);
    if (!changes) return { ok: false as const, reason: "invalid" as const, from: current.status };
    if (changes === "no_concepts" || changes === "change") return { ok: false as const, reason: changes, from: current.status };
    if (changes === "balance") return { ok: false as const, reason: changes, balance: balanceOf(current), from: current.status };
    if (!Object.keys(changes).length) return { ok: true as const, quote: current };
    // An extra is accepted on top of an accepted quote: it does not stay on one that nobody accepted, or that was lost.
    if (changes.status && !keepsExtras(changes.status) && current.extrasTotal > 0) {
      return { ok: false as const, reason: "extras" as const, from: current.status };
    }
    const newQuote: Quote = { ...current, ...changes };
    newQuote.terms = newQuote.status === "draft" ? undefined : terms;
    if (newQuote.status !== current.status) {
      newQuote.history = addEvent(current, {
        at: new Date().toISOString(),
        status: newQuote.status,
        from: current.status,
        ...(undo ? { undo: true as const } : {}),
        ...(newQuote.status === "accepted" && newQuote.acceptedByClient && !undo ? { byClient: true as const } : {}),
      });
    }
    const [g] = await tx
      .update(quotes)
      .set({
        ...toRow(newQuote, businessId),
        // Sending it, or renewing it, starts the count of visits.
        ...(newQuote.sentAt !== current.sentAt ? { viewCount: 0 } : {}),
        // Another acceptance, none, or a deposit that had not arrived: the one reported before no longer counts.
        ...(newQuote.acceptedAt !== current.acceptedAt || (current.paidAt && !newQuote.paidAt) ? { depositReportedAt: null } : {}),
      })
      .where(eq(quotes.id, current.id))
      .returning();
    return { ok: true as const, quote: aQuote(g, current.extrasTotal) };
  });
}

/** A quote at $0.00 is neither sent nor accepted: it first needs at least one concept. */
const ASK_CONCEPTS: readonly Quote["status"][] = ["sent", "accepted", "deposit_paid"];

/**
 * Changes the status if `allow` permits it. The same status is idempotent. Finishing a job without a balance left
 * closes it (see statusOnFinish).
 *
 * `seenBalance` is the balance the owner had on screen when they said it arrived. If an extra was accepted or cancelled
 * meanwhile it is another one, and it does not close. A page from before extras does not send it, which is fine without them.
 */
export async function transitionQuote(
  businessId: string,
  id: string,
  asked: Quote["status"],
  allow: (from: Quote["status"], to: Quote["status"]) => boolean,
  seenBalance?: number
): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q, { validityDays }) => {
    const next = asked === "finished" ? statusOnFinish(q) : asked;
    if (q.status === next) return {};
    if (!allow(q.status, asked)) return null;
    if (asked === "closed" && (seenBalance === undefined ? q.extrasTotal > 0 : seenBalance !== balanceOf(q))) return "balance";
    const reopens = q.status === "lost";
    if (reopens && next !== statusOnReopen(q)) return null;
    if (ASK_CONCEPTS.includes(next) && !(q.total > 0)) return "no_concepts";
    const now = new Date();
    return {
      status: next,
      ...(next === "deposit_paid" ? { paidAt: now.toISOString() } : {}),
      ...(asked === "finished" ? { finishedAt: now.toISOString(), followUpAt: addDays(now, FOLLOW_UP_DAYS_BALANCE).toISOString() } : {}),
      ...(next === "closed" ? { closedAt: now.toISOString() } : {}),
      // Follow-up counts from when it is sent and, again, from when it is accepted.
      // Reopening does not send it again: it keeps the dates it had.
      ...(next === "sent" && !reopens
        ? { sentAt: now.toISOString(), followUpAt: addDays(now, FOLLOW_UP_DAYS).toISOString() }
        : {}),
      // A draft older than its validity would reach the client already expired: it is dated today, like a renewal.
      ...(next === "sent" && !reopens && alreadyExpired(q.createdAt, validityDays, now) ? { createdAt: now.toISOString() } : {}),
      ...(next === "accepted"
        ? { acceptedAt: now.toISOString(), followUpAt: addDays(now, FOLLOW_UP_DAYS_ACCEPTED).toISOString() }
        : {}),
      // It was reopened: the previous acceptance no longer counts.
      ...(next === "draft" || next === "sent" ? { acceptedAt: undefined, acceptedByClient: undefined } : {}),
    };
  });
}

/**
 * Undoes a step marked by mistake: the acceptance (not the client's own), the deposit, the end of the job or the balance.
 * Only if `step` is still the current status; asking again for one that was just undone changes nothing.
 */
export async function undoLastStep(businessId: string, id: string, step: Quote["status"]): Promise<ChangedValue> {
  return withLock(
    belongsTo(businessId, id),
    (q) => {
      if (q.status === step) return undoStep(q, new Date());
      const last = q.history?.at(-1);
      return last && "status" in last && last.undo && last.from === step ? {} : null;
    },
    { undo: true }
  );
}

/** The day the job starts, or null to remove it. Only with the deposit in and the job not finished. */
export async function setStart(businessId: string, id: string, startsOn: string | null): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q) => {
    if (q.status !== "deposit_paid") return null;
    if ((q.startsOn ?? null) === startsOn) return {};
    return { startsOn: startsOn ?? undefined, history: addEvent(q, { at: new Date().toISOString(), startsOn }) };
  });
}

/** Fingerprint of the line items and the discount the owner is editing: someone else's change in between is not overwritten. */
export function priceVersion(q: Pick<Quote, "items" | "discountRule">): string {
  const items = q.items.map((i) => [i.description, i.quantity, i.unit, i.unitPrice]);
  const rule = q.discountRule && [q.discountRule.type, q.discountRule.value];
  return createHash("sha256").update(JSON.stringify([items, rule ?? null])).digest("base64url");
}

/**
 * Fingerprint of what the client sees in their link (concepts, amounts, deposit, description). The page
 * sends it when accepting: if the business changed the quote in the meantime, it no longer matches.
 */
export function clientVersion(q: Quote): string {
  // Without extras they stay out: a link opened before they existed keeps its version.
  const seen = { ...forClient(q), status: undefined, extrasTotal: q.extrasTotal || undefined };
  return createHash("sha256").update(JSON.stringify(seen)).digest("base64url");
}

/**
 * The same fingerprint of the quote on its own, whatever extras it has: what the client's page was loaded with. Accepting
 * an extra does not change it; the business reopening the quote with another price does.
 */
export const quoteVersion = (q: Quote): string => clientVersion({ ...q, extrasTotal: 0 });

/**
 * The client accepts from their link. Repeating it (double tap, reopening) changes nothing.
 * Only a quote that is sent, valid and in the version the client saw (`version`,
 * see clientVersion) is accepted: a draft or a quote the business changed afterwards is not.
 * Once accepted, the business cannot change line items or deposit, so what is stored is what was accepted.
 *
 * `notifyTo` is the business that must be notified: it only comes when this call changed the status.
 */
export async function acceptByClient(id: string, version: string): Promise<ChangedValue & { notifyTo?: string }> {
  let notifyTo: string | undefined;
  const change = await withLock(eq(quotes.id, id), (q, { validityDays }, businessId) => {
    // Their page is from before the acceptance, so from before any extra: one added since does not change what they accept.
    const sameQuote = version === quoteVersion(q);
    if (q.status === "accepted" && !q.acceptedByClient && sameQuote) {
      // The owner had marked it while this client had the link open: now it is the client's, and the owner cannot undo it.
      const at = new Date().toISOString();
      return { acceptedAt: at, acceptedByClient: true, history: addEvent(q, { at, status: "accepted", from: "accepted", byClient: true }) };
    }
    if (q.status === "accepted" || depositIn(q.status)) return {};
    if (q.status === "lost" || alreadyExpired(q.createdAt, validityDays)) return null;
    // Draft or without concepts: the business is still preparing it.
    if (q.status !== "sent" || !q.items.length) return "no_concepts";
    if (!sameQuote) return "change";
    notifyTo = businessId;
    const now = new Date();
    return {
      status: "accepted",
      acceptedAt: now.toISOString(),
      acceptedByClient: true,
      followUpAt: addDays(now, FOLLOW_UP_DAYS_ACCEPTED).toISOString(),
    };
  });
  return { ...change, notifyTo };
}

/**
 * The client says from their link that they made the deposit. Only the first time per acceptance returns the
 * quote: a double tap, a retry or another tab find it already written. `viewer` is the business of whoever is
 * signed in: the owner testing their own link does not use up the notice. It does not touch the status.
 *
 * A mark older than the acceptance belongs to a previous one: a version of the app that does not know the column
 * may have reopened the quote without clearing it. Hence the new mark is never older than the acceptance.
 */
export async function reportDeposit(id: string, viewer?: string): Promise<{ businessId: string; quote: Quote } | undefined> {
  const [f] = await getDb()
    .update(quotes)
    .set({ depositReportedAt: sql`greatest(${new Date().toISOString()}::timestamptz, ${quotes.acceptedAt})` })
    .where(
      and(
        eq(quotes.id, id),
        eq(quotes.status, "accepted"),
        or(isNull(quotes.depositReportedAt), lt(quotes.depositReportedAt, quotes.acceptedAt)),
        viewer ? ne(quotes.businessId, viewer) : undefined
      )
    )
    .returning();
  return f && { businessId: f.businessId, quote: aQuote(f, await extrasTotalOf(getDb(), f.id)) };
}

/**
 * Counts a visit to the client's link. Within `VISIT_WINDOW_MS` of the last one it is the same visit: only its
 * time moves. The row is locked, so two tabs at once count once and only one is `first`. `viewer` is the business
 * of whoever is signed in: its own quotes do not count. Drafts do not either: the client does not have them yet.
 * undefined if nothing was recorded; `first` if nobody had opened it.
 */
export async function recordVisit(
  id: string,
  viewer?: string,
  now: Date = new Date()
): Promise<{ first: boolean; businessId: string; quote: Quote } | undefined> {
  return getDb().transaction(async (tx) => {
    const [f] = await tx
      .select()
      .from(quotes)
      .where(and(eq(quotes.id, id), ne(quotes.status, "draft"), viewer ? ne(quotes.businessId, viewer) : undefined))
      .limit(1)
      .for("update");
    if (!f) return undefined;
    const count = f.viewCount ?? 0;
    const last = f.lastViewedAt?.getTime() ?? -Infinity;
    // With the count at zero it was just sent or renewed: a visit from before does not absorb this one.
    const same = count > 0 && now.getTime() - last < VISIT_WINDOW_MS;
    const views = {
      viewCount: same ? count : count + 1,
      firstViewedAt: f.firstViewedAt ?? now,
      lastViewedAt: now.getTime() > last ? now : f.lastViewedAt,
    };
    await tx.update(quotes).set(views).where(eq(quotes.id, id));
    return { first: !f.firstViewedAt, businessId: f.businessId, quote: aQuote({ ...f, ...views }, await extrasTotalOf(tx, f.id)) };
  });
}

/** Deletes a quote that has not been sent (see canErase). The others were already seen by the client and are kept. */
export async function deleteDraft(businessId: string, id: string): Promise<{ ok: true } | { ok: false; reason: "not_found" | "invalid" }> {
  const [f] = await getDb()
    .delete(quotes)
    .where(and(belongsTo(businessId, id), eq(quotes.status, "draft"), sql`(${quotes.history} is null or not ${quotes.history} @> '[{"status":"deposit_paid"}]'::jsonb)`))
    .returning({ id: quotes.id });
  if (f) return { ok: true };
  const [exists] = await getDb().select({ id: quotes.id }).from(quotes).where(belongsTo(businessId, id)).limit(1);
  return { ok: false, reason: exists ? "invalid" : "not_found" };
}

/** Moves the follow-up `days` days from now. Only if it is waiting for a reply, a deposit or the balance. */
export async function postponeFollowUp(businessId: string, id: string, days: number): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q) =>
    FOLLOW_UP_STATUSES.includes(q.status) ? { followUpAt: addDays(new Date(), days).toISOString() } : null
  );
}

/**
 * Renews a sent quote that has already expired: it is dated today, with the same validity and the
 * same terms, and follow-up counts again from today. The client can accept it again.
 */
export async function renewValidity(businessId: string, id: string): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q, { validityDays }) => {
    if (!isOverdue(q.status, q.createdAt, validityDays)) return null;
    const now = new Date();
    return {
      createdAt: now.toISOString(),
      sentAt: now.toISOString(),
      followUpAt: addDays(now, FOLLOW_UP_DAYS).toISOString(),
    };
  });
}

/**
 * Saves the client's name and/or phone that the note did not include and removes from `missing`
 * the phrases that asked for them. Does not apply to quotes with deposit paid or lost.
 * The data must already arrive validated and normalized (see completeDetailsBodySchema).
 */
export async function completeClientDetails(
  businessId: string,
  id: string,
  details: { name?: string; phone?: string; address?: string }
): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q) => {
    if (INCOMPLETE_STATUSES.includes(q.status)) return null;
    return {
      client: {
        ...q.client,
        ...(details.name !== undefined ? { name: details.name } : {}),
        ...(details.phone !== undefined ? { phone: details.phone } : {}),
        // It only completes: one that is already there was corrected in the editor, or agreed with the client.
        ...(details.address !== undefined && !q.client.address.trim() ? { address: details.address } : {}),
      },
      // The usual message greets by name as soon as there is one. The one the AI wrote stays as it is.
      ...(details.name !== undefined && q.message === standardMessage(q.client.name, q.job.description)
        ? { message: standardMessage(details.name, q.job.description) }
        : {}),
      missing: removeMissing(q.missing, {
        name: details.name !== undefined,
        phone: details.phone !== undefined,
      }),
    };
  });
}

/**
 * Saves what the owner corrected: the line items and the discount, with their totals (lib/edit-line-items.ts), and the
 * client and job details (lib/edit-details.ts). All or nothing. Only in draft or sent:
 * accepted is already an agreement. Invalid data throws AppError 400.
 */
export async function editQuote(
  businessId: string,
  id: string,
  { lineItems, details, before, discount, version }: EditQuoteBody,
  catalog: readonly PriceEntry[]
): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q) => {
    if (!editableLineItems(q.status)) return null;
    // Line items go by position: with other ones underneath, a price would land on the wrong concept.
    if (version !== undefined && version !== priceVersion(q)) return "change";
    if (details && before && detailsConflict(q, details, before)) return "change";
    const withDetails = details ? applyDetails(q, details) : {};
    const prices = lineItems || discount !== undefined ? applyPrices({ ...q, ...withDetails }, { lineItems, discount }, catalog) : {};
    return { ...withDetails, ...prices };
  });
}

/** Changes how much deposit is requested. Same statuses as the line items: accepted already has an agreed amount. */
export async function changeDeposit(businessId: string, id: string, rule: DepositRule): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q) => {
    if (!editableLineItems(q.status)) return null;
    if (rule.type === "amount" && rule.value > q.total) {
      throw new AppError(`El anticipo no puede pasar del total (${money2(q.total)}).`, 400);
    }
    return { depositRule: rule, deposit: calculateDeposit(q.total, rule) };
  });
}

// Re-exported so the callers of the folio keep importing it from here.
export { folioOf };
