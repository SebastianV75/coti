import { and, desc, eq, inArray } from "drizzle-orm";
import type { Subscription } from "./notifications-input";
import { getDb } from "./db/client";
import { pushSubscriptions } from "./db/schema";

/** Equipos que un negocio puede tener con avisos; al pasarse se sueltan los más viejos. */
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

/** El dueño apaga los avisos en un equipo: solo puede borrar los de su negocio. */
export async function deleteSubscription(businessId: string, endpoint: string): Promise<void> {
  await getDb()
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.businessId, businessId), eq(pushSubscriptions.endpoint, endpoint)));
}

/** El servicio push dijo que ese equipo ya no existe. */
export async function deleteDeadSubscription(endpoint: string): Promise<void> {
  await getDb().delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}
