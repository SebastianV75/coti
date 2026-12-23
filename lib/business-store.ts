import { and, eq } from "drizzle-orm";
import type { BusinessProfile } from "./business";
import { getDb } from "./db/client";
import { businesses, user } from "./db/schema";
import type { BusinessInput } from "./business-input";

/** A saved business: its profile, whose it is, whether it has finished the first steps and whether it wants emails. */
export type Business = BusinessProfile & { id: string; onboarding: boolean; emailNotices: boolean };

type Row = typeof businesses.$inferSelect;

export function toBusiness(f: Row): Business {
  return {
    id: f.id,
    onboarding: f.onboardedAt !== null,
    emailNotices: f.emailNotices,
    name: f.name,
    contactName: f.contactName,
    phone: f.phone,
    city: f.city,
    industry: f.industry,
    rfc: f.rfc,
    email: f.email,
    validityDays: f.validityDays,
    depositPct: f.depositPct,
    paymentTerms: f.paymentTerms,
    warranty: f.warranty,
    bank: f.bank,
    clabe: f.clabe,
    accountHolder: f.accountHolder,
  };
}

export async function businessOfUser(userId: string): Promise<Business | undefined> {
  const [f] = await getDb().select().from(businesses).where(eq(businesses.userId, userId)).limit(1);
  return f && toBusiness(f);
}

export async function businessById(id: string): Promise<Business | undefined> {
  const [f] = await getDb().select().from(businesses).where(eq(businesses.id, id)).limit(1);
  return f && toBusiness(f);
}

/** The user who owns a business. */
export async function ownerOf(businessId: string): Promise<string | undefined> {
  const [f] = await getDb().select({ userId: businesses.userId }).from(businesses).where(eq(businesses.id, businessId)).limit(1);
  return f?.userId;
}

/**
 * Where to email the owner: the address they sign in with, which is verified. Never the business's public one,
 * which nobody checked. undefined if they turned the emails off.
 */
export async function noticeEmailOf(businessId: string): Promise<string | undefined> {
  const [f] = await getDb()
    .select({ email: user.email })
    .from(businesses)
    .innerJoin(user, eq(user.id, businesses.userId))
    .where(and(eq(businesses.id, businessId), eq(businesses.emailNotices, true), eq(user.emailVerified, true)))
    .limit(1);
  return f?.email;
}

export async function setEmailNotices(businessId: string, on: boolean): Promise<void> {
  await getDb().update(businesses).set({ emailNotices: on }).where(eq(businesses.id, businessId));
}

/** Creates the account's business or updates the one it already has. `input` comes from `businessInputSchema`. */
export async function saveBusiness(userId: string, input: BusinessInput): Promise<Business> {
  const [f] = await getDb()
    .insert(businesses)
    .values({ ...input, userId })
    .onConflictDoUpdate({ target: businesses.userId, set: input })
    .returning();
  return toBusiness(f);
}

export async function finishOnboarding(businessId: string): Promise<void> {
  await getDb().update(businesses).set({ onboardedAt: new Date() }).where(eq(businesses.id, businessId));
}
