import { randomBytes } from "crypto";
import path from "path";
import { CATALOG, OFICIO_LABEL, categoriaKey } from "./catalog";
import { CATALOG_LIMITS, type ConceptoInput } from "./catalog-input";
import { dataDir } from "./db";
import { AppError } from "./errors";
import { quarantine, readJsonFile, serialQueue, statStamp, writeJsonAtomic } from "./json-file";
import { assertConceptMutable, conceptLocked } from "./security/catalog-guard";
import { cleanText } from "./security/sanitize-read";
import { unidadCatalogo } from "./pricing";
import type { PriceEntry } from "./types";

/**
 * "Mis precios" guardado en `catalog.json` dentro de dataDir(). Si no existe se siembra
 * con los 15 conceptos de ejemplo. La protección de la demo (lib/security/catalog-guard.ts)
 * se aplica aquí mismo, así ninguna ruta se la puede saltar.
 */

export function catalogFile(): string {
  return path.join(dataDir(), "catalog.json");
}

const chain = serialQueue();

type Snapshot = { file: string; stamp: string; entries: PriceEntry[] };
let snapshot: Snapshot | null = null;

const plano = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const claveDe = (p: { concepto: string; categoria: string }) => `${categoriaKey(p.categoria)}|${plano(p.concepto)}`;

/** Acepta entradas guardadas por versiones anteriores (con `oficio` en vez de `categoria`) y descarta basura. */
function toEntry(raw: unknown): PriceEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const categoria =
    typeof r.categoria === "string" && r.categoria.trim()
      ? r.categoria
      : typeof r.oficio === "string"
        ? OFICIO_LABEL[r.oficio] || r.oficio
        : "";
  const unidad = typeof r.unidad === "string" ? unidadCatalogo(r.unidad) : null;
  if (
    typeof r.id !== "string" ||
    !r.id ||
    typeof r.concepto !== "string" ||
    !r.concepto.trim() ||
    !categoria ||
    !unidad ||
    typeof r.precio !== "number" ||
    !Number.isFinite(r.precio) ||
    r.precio <= 0
  ) {
    return null;
  }
  return {
    id: r.id,
    concepto: cleanText(r.concepto, CATALOG_LIMITS.concepto),
    categoria: cleanText(categoria, CATALOG_LIMITS.categoria),
    unidad,
    precio: r.precio,
    ...(typeof r.costo === "number" && Number.isFinite(r.costo) && r.costo >= 0 ? { costo: r.costo } : {}),
  };
}

function seed(): PriceEntry[] {
  return CATALOG.map((p) => ({ ...p }));
}

const SEED_BY_ID = new Map(CATALOG.map((p) => [p.id, p]));

/**
 * Un catalog.json sembrado antes de que la lista de ejemplo trajera costos: en la demo, donde
 * los conceptos de ejemplo no se editan, toman el costo de la lista. Solo en memoria; en el
 * equipo del negocio (sin protección) se respeta lo guardado, aunque no tenga costo.
 */
function conCostoDeEjemplo(e: PriceEntry): PriceEntry {
  if (e.costo !== undefined || !conceptLocked(e.id)) return e;
  const s = SEED_BY_ID.get(e.id);
  return s?.costo !== undefined && s.precio === e.precio ? { ...e, costo: s.costo } : e;
}

async function readAll(): Promise<PriceEntry[]> {
  const file = catalogFile();
  const stamp = await statStamp(file);
  if (stamp && snapshot && snapshot.file === file && snapshot.stamp === stamp) return snapshot.entries;

  const parsed = await readJsonFile(file, "catalog.json");
  if (Array.isArray(parsed)) {
    const entries = parsed
      .map(toEntry)
      .filter((e): e is PriceEntry => e !== null)
      .slice(0, CATALOG_LIMITS.maxConceptos)
      .map(conCostoDeEjemplo);
    snapshot = stamp ? { file, stamp, entries } : null;
    return entries;
  }
  // Ausente, vacío o con otra forma: se aparta lo que haya y se siembra la lista de ejemplo.
  if (parsed !== undefined) await quarantine(file, "catalog.json");
  const initial = seed();
  await writeAll(initial);
  return initial;
}

async function writeAll(entries: PriceEntry[]): Promise<void> {
  const file = catalogFile();
  try {
    await writeJsonAtomic(file, entries);
    const stamp = await statStamp(file);
    snapshot = stamp ? { file, stamp, entries } : null;
  } catch (err) {
    snapshot = null;
    throw err;
  }
}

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

/** Catálogo vigente, en el orden en que se guardó. Nunca lanza por archivo ausente o dañado. */
export async function listCatalog(): Promise<PriceEntry[]> {
  return [...(await chain(readAll))];
}

/** Agrega un concepto ya validado con `conceptoInputSchema`. */
export async function addConcept(input: ConceptoInput): Promise<PriceEntry> {
  return chain(async () => {
    const all = [...(await readAll())];
    if (all.length >= CATALOG_LIMITS.maxConceptos) {
      throw new AppError(`Tu lista ya tiene ${CATALOG_LIMITS.maxConceptos} conceptos, el máximo. Borra alguno para agregar otro.`, 409);
    }
    const dup = duplicado(input, all);
    if (dup) throw new AppError(`Ya tienes «${dup.concepto}» en ${dup.categoria}.`, 409);
    const entry = toStored(input, newId(input.concepto, all), all);
    all.push(entry);
    await writeAll(all);
    return entry;
  });
}

export async function updateConcept(id: string, input: ConceptoInput): Promise<PriceEntry | undefined> {
  assertConceptMutable(id);
  return chain(async () => {
    const all = [...(await readAll())];
    const i = all.findIndex((p) => p.id === id);
    if (i < 0) return undefined;
    const dup = duplicado(input, all, id);
    if (dup) throw new AppError(`Ya tienes «${dup.concepto}» en ${dup.categoria}.`, 409);
    // El id no cambia: las cotizaciones y la IA lo siguen reconociendo.
    all[i] = toStored(input, id, all.filter((p) => p.id !== id));
    await writeAll(all);
    return all[i];
  });
}

export async function deleteConcept(id: string): Promise<boolean> {
  assertConceptMutable(id);
  return chain(async () => {
    const all = await readAll();
    const next = all.filter((p) => p.id !== id);
    if (next.length === all.length) return false;
    await writeAll(next);
    return true;
  });
}

export type ImportResult = {
  agregados: PriceEntry[];
  omitidos: { concepto: string; motivo: string }[];
};

/**
 * Agrega varios conceptos ya validados. Los que ya existen se omiten (no se pisan precios)
 * y al llegar al máximo se dejan de agregar; ambos casos se reportan.
 */
export async function importConcepts(rows: readonly ConceptoInput[]): Promise<ImportResult> {
  return chain(async () => {
    const all = [...(await readAll())];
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
    if (agregados.length) await writeAll(all);
    return { agregados, omitidos };
  });
}
