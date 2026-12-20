import { NextRequest, NextResponse } from "next/server";
import { importConcepts, listCatalog } from "@/lib/catalog-store";
import { CATALOG_LIMITS } from "@/lib/catalog-input";
import { AppError, toErrorResponse } from "@/lib/errors";
import { parsePastedList } from "@/lib/pasted-list";
import { readJsonLimited } from "@/lib/security/body-limit";
import { businessFromApi } from "@/lib/session";

export const runtime = "nodejs";

/** The pasted text (max. 60 thousand characters) in UTF-8 and as JSON fits in 256 KB. */
const MAX_BODY = 256 * 1024;

/**
 * Imports a pasted list. The server parses the text again with the same parser as the
 * preview (it does not trust rows already built by the browser) and adds only the valid ones.
 */
export async function POST(req: NextRequest) {
  try {
    const business = await businessFromApi(req.headers);
    const json = await readJsonLimited(req, MAX_BODY);
    const text = json && typeof json === "object" && !Array.isArray(json) ? (json as { text?: unknown }).text : undefined;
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
    if (!list.valid.length) {
      throw new AppError("Ninguna fila se puede cargar. Revisa que cada una tenga concepto, unidad y precio.", 400);
    }
    const { added, skipped } = await importConcepts(business.id, list.valid);
    const withErrors = list.rows.flatMap((f) => (f.ok ? [] : [{ row: f.row, reason: f.reason }]));
    return NextResponse.json({
      added,
      skipped: [...withErrors.map((e) => ({ concept: `Fila ${e.row}`, reason: e.reason })), ...skipped],
    });
  } catch (err) {
    return toErrorResponse(err, "POST /api/catalogo/importar");
  }
}
