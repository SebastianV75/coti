import { NextRequest, NextResponse } from "next/server";
import { deleteConcept, updateConcept } from "@/lib/catalog-store";
import { conceptInputSchema } from "@/lib/catalog-input";
import { AppError, errorResponse, toErrorResponse } from "@/lib/errors";
import { firstIssue, idSchema } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { businessFromApi } from "@/lib/session";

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
    const business = await businessFromApi(req.headers);
    const id = conceptId((await params).id);
    const json = await readJsonLimited(req, 4 * 1024);
    const body = conceptInputSchema.safeParse(json);
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    const concept = await updateConcept(business.id, id, body.data);
    if (!concept) return errorResponse(NOT_FOUND, 404);
    return NextResponse.json({ concept });
  } catch (err) {
    return toErrorResponse(err, "PATCH /api/catalogo/[id]");
  }
}

export const PUT = PATCH;

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const business = await businessFromApi(req.headers);
    const id = conceptId((await params).id);
    const ok = await deleteConcept(business.id, id);
    if (!ok) return errorResponse(NOT_FOUND, 404);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err, "DELETE /api/catalogo/[id]");
  }
}
