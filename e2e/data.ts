import { eq } from "drizzle-orm";
import { CATALOG } from "../lib/catalog";
import { getDb } from "../lib/db/client";
import { concepts, quotes, businesses, user } from "../lib/db/schema";
import { acceptExtraVerbally, createExtra } from "../lib/extras-store";
import type { Quote } from "../lib/types";
import { DATABASE_URL, ownerEmail } from "./env";
import { SEED } from "./seed";

// Tests write directly to the suite's database only for what the API does not allow
// (known data and past dates); everything else goes through the app.
process.env.DATABASE_URL = DATABASE_URL;

const toDate = (iso?: string) => (iso ? new Date(iso) : null);

/** Business of the current worker's account. */
export async function ownerBusiness(): Promise<string> {
  const [row] = await getDb()
    .select({ id: businesses.id })
    .from(businesses)
    .innerJoin(user, eq(user.id, businesses.userId))
    .where(eq(user.email, ownerEmail()));
  if (!row) throw new Error("The suite account has no business: the worker account fixture in e2e/base.ts did not run");
  return row.id;
}

/** Goes back to the known data: the `SEED` quotes and the 15 example concepts. The session stays open. */
export async function resetData(): Promise<void> {
  const businessId = await ownerBusiness();
  const db = getDb();
  await db.delete(quotes).where(eq(quotes.businessId, businessId));
  await db.delete(concepts).where(eq(concepts.businessId, businessId));
  await db.insert(concepts).values(CATALOG.map((p) => ({ ...p, businessId })));
  await db.insert(quotes).values(
    SEED.map((q) => ({
      ...q,
      businessId,
      createdAt: new Date(q.createdAt),
      followUpAt: new Date(q.followUpAt),
      sentAt: toDate(q.sentAt),
      acceptedAt: toDate(q.acceptedAt),
      paidAt: toDate(q.paidAt),
      finishedAt: toDate(q.finishedAt),
      closedAt: toDate(q.closedAt),
      // Like quotes from before visits were recorded: each test that needs visits makes them.
      viewCount: null,
    }))
  );
  // The folios of the tests continue after those of the seed (0101 to 0105).
  await db.update(businesses).set({ lastFolio: 105 }).where(eq(businesses.id, businessId));
}

/** Changes the suite business's name and returns the previous one to leave it as it was. */
export async function renameBusiness(name: string): Promise<string> {
  const id = await ownerBusiness();
  const [before] = await getDb().select({ name: businesses.name }).from(businesses).where(eq(businesses.id, id));
  await getDb().update(businesses).set({ name }).where(eq(businesses.id, id));
  return before.name;
}

/** Changes whatever is needed on a quote without going through the API rules. */
async function applyChange(id: string, set: Partial<typeof quotes.$inferInsert>): Promise<void> {
  const rows = await getDb().update(quotes).set(set).where(eq(quotes.id, id)).returning({ id: quotes.id });
  if (!rows.length) throw new Error(`Quote ${id} does not exist in the suite database`);
}

const daysAgoText = (n: number) => new Date(Date.now() - n * 86_400_000);

/** A quote with another deposit, for the totals of the dashboard. */
export async function setDeposit(id: string, deposit: number): Promise<void> {
  await applyChange(id, { deposit });
}

/** A quote with another total, for how it fits in the lists. */
export async function setTotal(id: string, total: number): Promise<void> {
  await applyChange(id, { total });
}

/** The day the job starts, past ones too; null when it has none. */
export async function setStart(id: string, daysFromNow: number | null): Promise<void> {
  await applyChange(id, { startsOn: daysFromNow === null ? null : daysAgoText(-daysFromNow).toISOString().slice(0, 10) });
}

/** The status changes without this screen knowing, like when the client accepts from their link. */
export async function changeFromElsewhere(id: string, status: Quote["status"]): Promise<void> {
  await applyChange(id, { status });
}

/** The client's details as an old note may have left them, for example without a phone: the API asks for one. */
export async function setClient(id: string, client: Quote["client"]): Promise<void> {
  await applyChange(id, { client });
}

/** Makes a quote's follow-up overdue: the API does not allow past dates. */
export async function expireFollowUp(id: string, status: Quote["status"] = "sent", daysAgo = 1): Promise<void> {
  await applyChange(id, { status, sentAt: daysAgoText(daysAgo + 3), followUpAt: daysAgoText(daysAgo) });
}

/** The quote as if it had been made `days` ago: its prices have already expired (validity is 15). */
export async function age(id: string, days: number): Promise<void> {
  await applyChange(id, { createdAt: daysAgoText(days) });
}

/** The client opened their link `count` times, the last one `hoursAgo`; 0 is "not opened". */
export async function setViews(id: string, count: number, hoursAgo = 0): Promise<void> {
  const last = count ? new Date(Date.now() - hoursAgo * 3_600_000) : null;
  await applyChange(id, { viewCount: count, firstViewedAt: last, lastViewedAt: last });
}

/** Adds an extra that waits for the client: the app does not create them yet. */
export async function addExtra(quoteId: string, id: string, concept: string, total: number): Promise<string> {
  const businessId = await ownerBusiness();
  const created = await createExtra(businessId, quoteId, { id, concept, total });
  if (!created.ok) throw new Error(`Could not create extra on ${quoteId}: ${created.reason}`);
  return businessId;
}

/** Adds and accepts an extra directly on a quote so dashboard total and search tests can verify jobTotal(). */
export async function addAcceptedExtra(quoteId: string, id: string, concept: string, total: number): Promise<void> {
  const businessId = await addExtra(quoteId, id, concept, total);
  const accepted = await acceptExtraVerbally(businessId, quoteId, id);
  if (!accepted.ok) throw new Error(`Could not accept extra on ${quoteId}: ${accepted.reason}`);
}

/**
 * Replaces the worker's quotes with `count` synthetic rows covering all statuses and > 5 pending items in Hoy,
 * including a known old quote (`COT-2026-0050`) past row 100. Call `resetData()` afterwards.
 */
export async function seedManyQuotes(count = 160): Promise<{
  total: number;
  finishedCount: number;
  finishedInFirst50: number;
  pendingToday: number;
  oldFolio: string;
}> {
  const businessId = await ownerBusiness();
  const db = getDb();
  await db.delete(quotes).where(eq(quotes.businessId, businessId));

  const now = Date.now();
  const template = SEED[0];
  const rows: (typeof quotes.$inferInsert)[] = [];
  let finishedCount = 0;
  let finishedInFirst50 = 0;
  let pendingToday = 0;

  for (let i = 0; i < count; i++) {
    // Newest first in descending createdAt order; folio counts down from count..1 so folio 0050 is past row 50/100.
    const num = count - i;
    const folio = `COT-2026-${String(num).padStart(4, "0")}`;
    const createdAt = new Date(now - (i + 1) * 3_600_000);
    let status: Quote["status"];
    let sentAt: Date | null = null;
    let acceptedAt: Date | null = null;
    let paidAt: Date | null = null;
    let finishedAt: Date | null = null;
    let closedAt: Date | null = null;
    let followUpAt = new Date(now + 10 * 86_400_000);

    if (num === 50) {
      status = "closed";
      sentAt = createdAt;
      acceptedAt = createdAt;
      paidAt = createdAt;
      finishedAt = createdAt;
      closedAt = createdAt;
    } else if (i < 28) {
      // 28 overdue sent quotes so Hoy has > 25 pending items (5 -> 25 still leaves more to load).
      status = "sent";
      sentAt = new Date(now - (i + 4) * 86_400_000);
      followUpAt = new Date(now - (i + 1) * 86_400_000);
      pendingToday++;
    } else if (i === 28 || i === 105) {
      // Accepted quotes: one in the top 50 and one past row 100 (loaded only via "Ver más").
      status = "accepted";
      sentAt = createdAt;
      acceptedAt = createdAt;
      followUpAt = new Date(now - 86_400_000);
      pendingToday++;
    } else if (i % 7 === 0) {
      status = "finished";
      sentAt = createdAt;
      acceptedAt = createdAt;
      paidAt = createdAt;
      finishedAt = createdAt;
      finishedCount++;
      if (i < 50) finishedInFirst50++;
    } else if (i % 5 === 0) {
      status = "deposit_paid";
      sentAt = createdAt;
      acceptedAt = createdAt;
      paidAt = createdAt;
    } else {
      status = "closed";
      sentAt = createdAt;
      acceptedAt = createdAt;
      paidAt = createdAt;
      finishedAt = createdAt;
      closedAt = createdAt;
    }

    rows.push({
      ...template,
      id: `many-${businessId.slice(0, 8)}-${String(num).padStart(4, "0")}`,
      businessId,
      folio,
      status,
      createdAt,
      sentAt,
      acceptedAt,
      paidAt,
      finishedAt,
      closedAt,
      followUpAt,
      client: {
        name: `Cliente Lote ${num}`,
        phone: `52551000${String(num).padStart(4, "0")}`,
        address: `Calle ${num}`,
      },
      job: { ...template.job, trade: "pintura", description: `Trabajo lote ${num}` },
      subtotal: 10000,
      iva: 1600,
      total: 11600,
      deposit: 5800,
      viewCount: null,
    });
  }

  await db.insert(quotes).values(rows);
  await db.update(businesses).set({ lastFolio: count }).where(eq(businesses.id, businessId));
  return { total: count, finishedCount, finishedInFirst50, pendingToday, oldFolio: "COT-2026-0050" };
}
