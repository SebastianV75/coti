import { randomBytes } from "crypto";
import { and, asc, eq } from "drizzle-orm";
import { categoriaKey } from "./catalog";
import { CATALOG_LIMITS, type ConceptoInput } from "./catalog-input";
import { getDb, type Ejecutor } from "./db/cliente";
import { conceptos, negocios } from "./db/esquema";
import { AppError } from "./errors";
import type { PriceEntry } from "./types";

/** "Mis precios" de cada negocio, en Postgres. Un negocio nuevo arranca con la lista vacía. */

const plano = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const claveDe = (p: { concepto: string; categoria: string }) => `${categoriaKey(p.categoria)}|${plano(p.concepto)}`;

function aEntrada(f: typeof conceptos.$inferSelect): PriceEntry {
  return {
    id: f.id,
    categoria: f.categoria,
    concepto: f.concepto,
    unidad: f.unidad,
    precio: f.precio,
    ...(f.costo !== null ? { costo: f.costo } : {}),
  };
}

/** Catálogo vigente, en el orden en que se guardó. */
export async function listCatalog(negocioId: string, db: Ejecutor = getDb()): Promise<PriceEntry[]> {
  const filas = await db.select().from(conceptos).where(eq(conceptos.negocioId, negocioId)).orderBy(asc(conceptos.orden));
  return filas.map(aEntrada);
}

/**
 * Cambios al catálogo de un negocio, uno a la vez: se bloquea la fila del negocio para que
 * dos altas simultáneas no pasen juntas la revisión de duplicados ni la del máximo.
 */
async function conCatalogo<T>(negocioId: string, fn: (all: PriceEntry[], tx: Ejecutor) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.select({ id: negocios.id }).from(negocios).where(eq(negocios.id, negocioId)).for("update");
    return fn(await listCatalog(negocioId, tx), tx);
  });
}

const esDe = (negocioId: string, id: string) => and(eq(conceptos.negocioId, negocioId), eq(conceptos.id, id));

/** Id estable y legible para la IA: el concepto en minúsculas sin acentos y un sufijo al azar. */
function newId(concepto: string, existing: readonly PriceEntry[]): string {
  const slug = plano(concepto).replace(/ /g, "-").slice(0, 40).replace(/-+$/, "") || "concepto";
  for (;;) {
    const id = `${slug}-${randomBytes(3).toString("hex")}`;
    if (!existing.some((p) => p.id === id)) return id;
  }
}

/** Si la categoría ya existe con otra escritura ("climas" y "Climas") se usa la que ya está. */
function categoriaCanonica(categoria: string, entries: readonly PriceEntry[]): string {
  const k = categoriaKey(categoria);
  return entries.find((p) => categoriaKey(p.categoria) === k)?.categoria ?? categoria;
}

function duplicado(input: { concepto: string; categoria: string }, entries: readonly PriceEntry[], exceptId?: string) {
  const k = claveDe(input);
  return entries.find((p) => p.id !== exceptId && claveDe(p) === k);
}

function toStored(input: ConceptoInput, id: string, entries: readonly PriceEntry[]): PriceEntry {
  return {
    id,
    categoria: categoriaCanonica(input.categoria, entries),
    concepto: input.concepto,
    unidad: input.unidad,
    precio: input.precio,
    ...(input.costo !== undefined ? { costo: input.costo } : {}),
  };
}

/** Agrega un concepto ya validado con `conceptoInputSchema`. */
export async function addConcept(negocioId: string, input: ConceptoInput): Promise<PriceEntry> {
  return conCatalogo(negocioId, async (all, tx) => {
    if (all.length >= CATALOG_LIMITS.maxConceptos) {
      throw new AppError(`Tu lista ya tiene ${CATALOG_LIMITS.maxConceptos} conceptos, el máximo. Borra alguno para agregar otro.`, 409);
    }
    const dup = duplicado(input, all);
    if (dup) throw new AppError(`Ya tienes «${dup.concepto}» en ${dup.categoria}.`, 409);
    const entry = toStored(input, newId(input.concepto, all), all);
    await tx.insert(conceptos).values({ ...entry, negocioId });
    return entry;
  });
}

export async function updateConcept(negocioId: string, id: string, input: ConceptoInput): Promise<PriceEntry | undefined> {
  return conCatalogo(negocioId, async (all, tx) => {
    if (!all.some((p) => p.id === id)) return undefined;
    const dup = duplicado(input, all, id);
    if (dup) throw new AppError(`Ya tienes «${dup.concepto}» en ${dup.categoria}.`, 409);
    // El id no cambia: las cotizaciones y la IA lo siguen reconociendo.
    const entry = toStored(input, id, all.filter((p) => p.id !== id));
    await tx.update(conceptos).set({ ...entry, costo: entry.costo ?? null }).where(esDe(negocioId, id));
    return entry;
  });
}

export async function deleteConcept(negocioId: string, id: string): Promise<boolean> {
  const borradas = await getDb().delete(conceptos).where(esDe(negocioId, id)).returning({ id: conceptos.id });
  return borradas.length > 0;
}

export type ImportResult = {
  agregados: PriceEntry[];
  omitidos: { concepto: string; motivo: string }[];
};

/**
 * Agrega varios conceptos ya validados. Los que ya existen se omiten (no se pisan precios)
 * y al llegar al máximo se dejan de agregar; ambos casos se reportan.
 */
export async function importConcepts(negocioId: string, rows: readonly ConceptoInput[]): Promise<ImportResult> {
  return conCatalogo(negocioId, async (guardados, tx) => {
    const all = [...guardados];
    const agregados: PriceEntry[] = [];
    const omitidos: ImportResult["omitidos"] = [];
    for (const row of rows.slice(0, CATALOG_LIMITS.maxFilasImportacion)) {
      const dup = duplicado(row, all);
      if (dup) {
        omitidos.push({ concepto: row.concepto, motivo: `Ya está en tu lista en ${dup.categoria}.` });
        continue;
      }
      if (all.length >= CATALOG_LIMITS.maxConceptos) {
        omitidos.push({ concepto: row.concepto, motivo: `Tu lista llegó al máximo de ${CATALOG_LIMITS.maxConceptos} conceptos.` });
        continue;
      }
      const entry = toStored(row, newId(row.concepto, all), all);
      all.push(entry);
      agregados.push(entry);
    }
    if (agregados.length) await tx.insert(conceptos).values(agregados.map((e) => ({ ...e, negocioId })));
    return { agregados, omitidos };
  });
}
