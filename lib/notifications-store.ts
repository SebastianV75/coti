import { and, desc, eq, inArray } from "drizzle-orm";
import type { Subscription } from "./notifications-input";
import { getDb } from "./db/client";
import { pushSubscriptions } from "./db/schema";

/** Devices a business can have with notifications; beyond that the oldest are dropped. */
export const MAX_DEVICES = 10;

export async function saveSubscription(businessId: string, { endpoint, keys }: Subscription): Promise<void> {
  const row = { businessId, p256dh: keys.p256dh, auth: keys.auth, createdAt: new Date() };
  await getDb()
    .insert(pushSubscriptions)
    .values({ endpoint, ...row })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: row });
  const extras = await getDb()
    .select({ endpoint: pushSubscriptions.endpoint })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.businessId, businessId))
    .orderBy(desc(pushSubscriptions.createdAt))
    .offset(MAX_DEVICES);
  if (extras.length) {
    await getDb().delete(pushSubscriptions).where(inArray(pushSubscriptions.endpoint, extras.map((s) => s.endpoint)));
  }
}

export async function subscriptionsOf(businessId: string) {
  return getDb().select().from(pushSubscriptions).where(eq(pushSubscriptions.businessId, businessId));
}

/** The owner turns off notifications on a device: they can only delete those of their business. */
export async function deleteSubscription(businessId: string, endpoint: string): Promise<void> {
  await getDb()
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.businessId, businessId), eq(pushSubscriptions.endpoint, endpoint)));
}

/** The push service said that device no longer exists. */
export async function deleteDeadSubscription(endpoint: string): Promise<void> {
  await getDb().delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}
