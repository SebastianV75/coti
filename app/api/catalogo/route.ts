import { NextRequest, NextResponse } from "next/server";
import { addConcept, listCatalog } from "@/lib/catalog-store";
import { CATALOG_LIMITS, conceptoInputSchema } from "@/lib/catalog-input";
import { AppError, toErrorResponse } from "@/lib/errors";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { negocioDeApi } from "@/lib/sesion";

export const runtime = "nodejs";

/** Un concepto pesa unos cientos de bytes: 4 KB sobra. */
const MAX_BODY = 4 * 1024;

export async function GET(req: NextRequest) {
  try {
    const negocio = await negocioDeApi(req.headers);
    const conceptos = await listCatalog(negocio.id);
    return NextResponse.json({ conceptos, maximo: CATALOG_LIMITS.maxConceptos });
  } catch (err) {
    return toErrorResponse(err, "GET /api/catalogo");
  }
}

export async function POST(req: NextRequest) {
  try {
    const negocio = await negocioDeApi(req.headers);
    const json = await readJsonLimited(req, MAX_BODY);
    const body = conceptoInputSchema.safeParse(json);
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    const concepto = await addConcept(negocio.id, body.data);
    return NextResponse.json({ concepto }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err, "POST /api/catalogo");
  }
}
