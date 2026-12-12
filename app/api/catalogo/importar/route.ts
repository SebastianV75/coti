import { NextRequest, NextResponse } from "next/server";
import { importConcepts, listCatalog } from "@/lib/catalog-store";
import { conProteccion } from "@/lib/catalog-api";
import { CATALOG_LIMITS } from "@/lib/catalog-input";
import { AppError, toErrorResponse } from "@/lib/errors";
import { parseListaPegada } from "@/lib/lista-pegada";
import { readJsonLimited } from "@/lib/security/body-limit";
import { permisosDeRequest } from "@/lib/security/dueno-request";

export const runtime = "nodejs";

/** El texto pegado (máx. 60 mil caracteres) en UTF-8 y como JSON cabe en 256 KB. */
const MAX_BODY = 256 * 1024;

/**
 * Importa una lista pegada. El servidor vuelve a leer el texto con el mismo parser de la
 * vista previa (no confía en filas ya armadas por el navegador) y agrega solo las válidas.
 */
export async function POST(req: NextRequest) {
  try {
    const json = await readJsonLimited(req, MAX_BODY);
    const texto = json && typeof json === "object" && !Array.isArray(json) ? (json as { texto?: unknown }).texto : undefined;
    if (typeof texto !== "string" || !texto.trim()) {
      throw new AppError("Pega la lista: concepto, unidad y precio en cada fila.", 400);
    }
    if (texto.length > CATALOG_LIMITS.maxTextoImportacion) {
      throw new AppError(
        `La lista es demasiado larga. Pega hasta ${CATALOG_LIMITS.maxFilasImportacion} filas a la vez.`,
        413
      );
    }

    const actual = await listCatalog();
    const lista = parseListaPegada(texto, { existentes: actual });
    if (!lista.validas.length) {
      throw new AppError("Ninguna fila se puede cargar. Revisa que cada una tenga concepto, unidad y precio.", 400);
    }
    const { agregados, omitidos } = await importConcepts(lista.validas);
    const conErrores = lista.filas.flatMap((f) => (f.ok ? [] : [{ fila: f.fila, motivo: f.motivo }]));
    return NextResponse.json({
      agregados: conProteccion(agregados, permisosDeRequest(req)),
      omitidos: [...conErrores.map((e) => ({ concepto: `Fila ${e.fila}`, motivo: e.motivo })), ...omitidos],
    });
  } catch (err) {
    return toErrorResponse(err, "POST /api/catalogo/importar");
  }
}
