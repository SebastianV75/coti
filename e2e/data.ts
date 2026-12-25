import { eq } from "drizzle-orm";
import { CATALOG } from "../lib/catalog";
import { getDb } from "../lib/db/client";
import { concepts, quotes, businesses, user } from "../lib/db/schema";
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
