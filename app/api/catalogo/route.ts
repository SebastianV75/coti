import { NextRequest, NextResponse } from "next/server";
import { addConcept, listCatalog } from "@/lib/catalog-store";
import { conProteccion } from "@/lib/catalog-api";
import { CATALOG_LIMITS, conceptoInputSchema } from "@/lib/catalog-input";
import { AppError, toErrorResponse } from "@/lib/errors";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { permisosDeRequest } from "@/lib/security/dueno-request";

export const runtime = "nodejs";

/** Un concepto pesa unos cientos de bytes: 4 KB sobra. */
const MAX_BODY = 4 * 1024;

export async function GET(req: NextRequest) {
  try {
    // Sin cookie de dueño (con COTI_CLAVE_DUENO definida) la lista sale sin costos.
    const conceptos = conProteccion(await listCatalog(), permisosDeRequest(req));
    return NextResponse.json({ conceptos, maximo: CATALOG_LIMITS.maxConceptos });
  } catch (err) {
    return toErrorResponse(err, "GET /api/catalogo");
  }
}

export async function POST(req: NextRequest) {
  try {
    const json = await readJsonLimited(req, MAX_BODY);
    const body = conceptoInputSchema.safeParse(json);
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    const concepto = await addConcept(body.data);
    return NextResponse.json({ concepto: conProteccion([concepto], permisosDeRequest(req))[0] }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err, "POST /api/catalogo");
  }
}
