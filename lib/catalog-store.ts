import { randomBytes } from "crypto";
import { and, asc, eq } from "drizzle-orm";
import { categoryKey } from "./catalog";
import { CATALOG_LIMITS, type ConceptInput } from "./catalog-input";
import { getDb, type Executor } from "./db/cliente";
import { concepts, businesses } from "./db/esquema";
import { AppError } from "./errors";
import type { PriceEntry } from "./types";

/** "Mis precios" de cada negocio, en Postgres. Un negocio nuevo arranca con la lista vacía. */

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

/** Catálogo vigente, en el orden en que se guardó. */
export async function listCatalog(businessId: string, db: Executor = getDb()): Promise<PriceEntry[]> {
  const rows = await db.select().from(concepts).where(eq(concepts.businessId, businessId)).orderBy(asc(concepts.position));
  return rows.map(toInput);
}

/**
 * Cambios al catálogo de un negocio, uno a la vez: se bloquea la fila del negocio para que
 * dos altas simultáneas no pasen juntas la revisión de duplicados ni la del máximo.
 */
async function withCatalog<T>(businessId: string, fn: (all: PriceEntry[], tx: Executor) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, businessId)).for("update");
    return fn(await listCatalog(businessId, tx), tx);
  });
}

const belongsTo = (businessId: string, id: string) => and(eq(concepts.businessId, businessId), eq(concepts.id, id));

/** Id estable y legible para la IA: el concepto en minúsculas sin acentos y un sufijo al azar. */
function newId(concept: string, existing: readonly PriceEntry[]): string {
  const slug = plan(concept).replace(/ /g, "-").slice(0, 40).replace(/-+$/, "") || "concepto";
  for (;;) {
    const id = `${slug}-${randomBytes(3).toString("hex")}`;
    if (!existing.some((p) => p.id === id)) return id;
  }
}

/** Si la categoría ya existe con otra escritura ("climas" y "Climas") se usa la que ya está. */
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

/** Agrega un concepto ya validado con `conceptoInputSchema`. */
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
    // El id no cambia: las cotizaciones y la IA lo siguen reconociendo.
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
  skipped: { concept: string; reason: string }[];
};

/**
 * Agrega varios conceptos ya validados. Los que ya existen se omiten (no se pisan precios)
 * y al llegar al máximo se dejan de agregar; ambos casos se reportan.
 */
export async function importConcepts(businessId: string, rows: readonly ConceptInput[]): Promise<ImportResult> {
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
    return { added, skipped };
  });
}
