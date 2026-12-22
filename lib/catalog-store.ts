import { randomBytes } from "crypto";
import { and, asc, eq } from "drizzle-orm";
import { categoryKey } from "./catalog";
import { CATALOG_LIMITS, type ConceptInput } from "./catalog-input";
import { getDb, type Executor } from "./db/client";
import { concepts, businesses } from "./db/schema";
import { AppError } from "./errors";
import type { PriceEntry } from "./types";

/** Each business's "Mis precios", in Postgres. A new business starts with an empty list. */

const plan = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const keyOf = (p: { concept: string; category: string }) => `${categoryKey(p.category)}|${plan(p.concept)}`;

function toInput(f: typeof concepts.$inferSelect): PriceEntry {
  return {
    id: f.id,
    category: f.category,
    concept: f.concept,
    unit: f.unit,
    price: f.price,
    ...(f.cost !== null ? { cost: f.cost } : {}),
  };
}

/** Current catalog, in the order it was saved. */
export async function listCatalog(businessId: string, db: Executor = getDb()): Promise<PriceEntry[]> {
  const rows = await db.select().from(concepts).where(eq(concepts.businessId, businessId)).orderBy(asc(concepts.position));
  return rows.map(toInput);
}

/** Whether the business has at least one concept saved, without fetching the whole list. */
export async function hasCatalogConcepts(businessId: string, db: Executor = getDb()): Promise<boolean> {
  const [row] = await db.select({ id: concepts.id }).from(concepts).where(eq(concepts.businessId, businessId)).limit(1);
  return row !== undefined;
}

/**
 * Changes to a business's catalog, one at a time: the business row is locked so that
 * two simultaneous additions do not pass the duplicate check or the maximum check together.
 */
async function withCatalog<T>(businessId: string, fn: (all: PriceEntry[], tx: Executor) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, businessId)).for("update");
    return fn(await listCatalog(businessId, tx), tx);
  });
}

const belongsTo = (businessId: string, id: string) => and(eq(concepts.businessId, businessId), eq(concepts.id, id));

/** Stable, readable id for the AI: the concept in lowercase without accents and a random suffix. */
function newId(concept: string, existing: readonly PriceEntry[]): string {
  const slug = plan(concept).replace(/ /g, "-").slice(0, 40).replace(/-+$/, "") || "concepto";
  for (;;) {
    const id = `${slug}-${randomBytes(3).toString("hex")}`;
    if (!existing.some((p) => p.id === id)) return id;
  }
}

/** If the category already exists with another spelling ("climas" and "Climas") the existing one is used. */
function canonicalCategory(category: string, entries: readonly PriceEntry[]): string {
  const k = categoryKey(category);
  return entries.find((p) => categoryKey(p.category) === k)?.category ?? category;
}

function duplicate(input: { concept: string; category: string }, entries: readonly PriceEntry[], exceptId?: string) {
  const k = keyOf(input);
  return entries.find((p) => p.id !== exceptId && keyOf(p) === k);
}

function toStored(input: ConceptInput, id: string, entries: readonly PriceEntry[]): PriceEntry {
  return {
    id,
    category: canonicalCategory(input.category, entries),
    concept: input.concept,
    unit: input.unit,
    price: input.price,
    ...(input.cost !== undefined ? { cost: input.cost } : {}),
  };
}

/** Adds a concept already validated with `conceptInputSchema`. */
export async function addConcept(businessId: string, input: ConceptInput): Promise<PriceEntry> {
  return withCatalog(businessId, async (all, tx) => {
    if (all.length >= CATALOG_LIMITS.maxConcepts) {
      throw new AppError(`Tu lista ya tiene ${CATALOG_LIMITS.maxConcepts} conceptos, el máximo. Borra alguno para agregar otro.`, 409);
    }
    const dup = duplicate(input, all);
    if (dup) throw new AppError(`Ya tienes «${dup.concept}» en ${dup.category}.`, 409);
    const entry = toStored(input, newId(input.concept, all), all);
    await tx.insert(concepts).values({ ...entry, businessId });
    return entry;
  });
}

export async function updateConcept(businessId: string, id: string, input: ConceptInput): Promise<PriceEntry | undefined> {
  return withCatalog(businessId, async (all, tx) => {
    if (!all.some((p) => p.id === id)) return undefined;
    const dup = duplicate(input, all, id);
    if (dup) throw new AppError(`Ya tienes «${dup.concept}» en ${dup.category}.`, 409);
    // The id does not change: quotes and the AI keep recognizing it.
    const entry = toStored(input, id, all.filter((p) => p.id !== id));
    await tx.update(concepts).set({ ...entry, cost: entry.cost ?? null }).where(belongsTo(businessId, id));
    return entry;
  });
}

export async function deleteConcept(businessId: string, id: string): Promise<boolean> {
  const deleted = await getDb().delete(concepts).where(belongsTo(businessId, id)).returning({ id: concepts.id });
  return deleted.length > 0;
}

export type ImportResult = {
  added: PriceEntry[];
  /** Concepts that were already there and whose price the person chose to change. */
  updated: PriceEntry[];
  skipped: { concept: string; reason: string }[];
};

/** New price of a concept that is already in the list. Its name, category and cost do not change. */
export type PriceChange = Pick<PriceEntry, "id" | "unit" | "price">;

/**
 * Adds several already-validated concepts. Those that already exist are skipped (prices are not
 * overwritten) and on reaching the maximum no more are added; both cases are reported. The only prices
 * that change are the ones in `changes`, which the person chose one by one.
 */
export async function importConcepts(
  businessId: string,
  rows: readonly ConceptInput[],
  changes: readonly PriceChange[] = []
): Promise<ImportResult> {
  return withCatalog(businessId, async (savedItems, tx) => {
    const all = [...savedItems];
    const added: PriceEntry[] = [];
    const skipped: ImportResult["skipped"] = [];
    for (const row of rows.slice(0, CATALOG_LIMITS.maxImportRows)) {
      const dup = duplicate(row, all);
      if (dup) {
        skipped.push({ concept: row.concept, reason: `Ya está en tu lista en ${dup.category}.` });
        continue;
      }
      if (all.length >= CATALOG_LIMITS.maxConcepts) {
        skipped.push({ concept: row.concept, reason: `Tu lista llegó al máximo de ${CATALOG_LIMITS.maxConcepts} conceptos.` });
        continue;
      }
      const entry = toStored(row, newId(row.concept, all), all);
      all.push(entry);
      added.push(entry);
    }
    if (added.length) await tx.insert(concepts).values(added.map((e) => ({ ...e, businessId })));
    const updated: PriceEntry[] = [];
    for (const { id, unit, price } of changes) {
      const current = savedItems.find((p) => p.id === id);
      if (!current) continue;
      await tx.update(concepts).set({ unit, price }).where(belongsTo(businessId, id));
      updated.push({ ...current, unit, price });
    }
    return { added, updated, skipped };
  });
}
