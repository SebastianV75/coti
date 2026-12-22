import { NextRequest, NextResponse } from "next/server";
import { categoryKey } from "@/lib/catalog";
import { CATALOG_LIMITS } from "@/lib/catalog-input";
import { importConcepts, listCatalog, type PriceChange } from "@/lib/catalog-store";
import { AppError, toErrorResponse } from "@/lib/errors";
import { parsePastedList, type PastedList } from "@/lib/pasted-list";
import { readJsonLimited } from "@/lib/security/body-limit";
import { businessFromApi } from "@/lib/session";
import type { PriceEntry } from "@/lib/types";

export const runtime = "nodejs";

/** The pasted text (max. 60 thousand characters) in UTF-8 and as JSON fits in 256 KB. */
const MAX_BODY = 256 * 1024;

/**
 * Imports a pasted list. The server parses the text again with the same parser as the
 * preview (it does not trust rows already built by the browser) and adds only the valid ones.
 * `replace` has the ids of the concepts whose price the person chose to change; without it, a concept
 * that is already in the list stays as it is.
 */
export async function POST(req: NextRequest) {
  try {
    const business = await businessFromApi(req.headers);
    const json = await readJsonLimited(req, MAX_BODY);
    const { text, replace } = (json && typeof json === "object" && !Array.isArray(json) ? json : {}) as Record<string, unknown>;
    if (typeof text !== "string" || !text.trim()) {
      throw new AppError("Pega la lista: concepto, unidad y precio en cada fila.", 400);
    }
    if (text.length > CATALOG_LIMITS.maxImportText) {
      throw new AppError(
        `La lista es demasiado larga. Pega hasta ${CATALOG_LIMITS.maxImportRows} filas a la vez.`,
        413
      );
    }

    const current = await listCatalog(business.id);
    const list = parsePastedList(text, { existing: current });
    const changes = priceChanges(list, current, replace);
    if (!list.valid.length && !changes.size) {
      throw new AppError("Ninguna fila se puede cargar. Revisa que cada una tenga concepto, unidad y precio.", 400);
    }
    const { added, updated, skipped } = await importConcepts(business.id, list.valid, [...changes.values()]);
    const withErrors = list.rows.flatMap((f) => (f.ok || changes.has(f.row) ? [] : [{ row: f.row, reason: f.reason }]));
    return NextResponse.json({
      added,
      updated,
      skipped: [...withErrors.map((e) => ({ concept: `Fila ${e.row}`, reason: e.reason })), ...skipped],
    });
  } catch (err) {
    return toErrorResponse(err, "POST /api/catalogo/importar");
  }
}

/** The repeated rows whose concept is in `replace`, by row number. The first row of each concept counts. */
function priceChanges(list: PastedList, current: readonly PriceEntry[], replace: unknown): Map<number, PriceChange> {
  const pending = new Set(Array.isArray(replace) ? replace.filter((id) => typeof id === "string") : []);
  const changes = new Map<number, PriceChange>();
  for (const row of list.rows) {
    if (row.ok || !row.duplicate) continue;
    const { concept, category, unit, price } = row.duplicate;
    const entry = current.find(
      (p) => categoryKey(p.category) === categoryKey(category) && categoryKey(p.concept) === categoryKey(concept)
    );
    if (entry && pending.delete(entry.id)) changes.set(row.row, { id: entry.id, unit, price });
  }
  return changes;
}
