import { NextRequest, NextResponse } from "next/server";
import { deleteConcept, updateConcept } from "@/lib/catalog-store";
import { conProteccion } from "@/lib/catalog-api";
import { conceptoInputSchema } from "@/lib/catalog-input";
import { AppError, errorResponse, toErrorResponse } from "@/lib/errors";
import { firstIssue, idSchema } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { assertConceptMutable } from "@/lib/security/catalog-guard";
import { permisosDeRequest } from "@/lib/security/dueno-request";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const NOT_FOUND = "No encontramos ese concepto. Recarga la página.";

function conceptId(raw: unknown): string {
  const r = idSchema.safeParse(raw);
  if (!r.success) throw new AppError("Identificador de concepto inválido.", 400);
  return r.data;
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const id = conceptId((await params).id);
    const permisos = permisosDeRequest(req);
    // Antes de leer el cuerpo: un concepto de ejemplo protegido no se toca.
    assertConceptMutable(id, permisos);
    const json = await readJsonLimited(req, 4 * 1024);
    const body = conceptoInputSchema.safeParse(json);
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    const concepto = await updateConcept(id, body.data, permisos);
    if (!concepto) return errorResponse(NOT_FOUND, 404);
    return NextResponse.json({ concepto: conProteccion([concepto], permisos)[0] });
  } catch (err) {
    return toErrorResponse(err, "PATCH /api/catalogo/[id]");
  }
}

export const PUT = PATCH;

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const id = conceptId((await params).id);
    const ok = await deleteConcept(id, permisosDeRequest(req));
    if (!ok) return errorResponse(NOT_FOUND, 404);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err, "DELETE /api/catalogo/[id]");
  }
}
