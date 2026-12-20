import { NextRequest, NextResponse } from "next/server";
import { addConcept, listCatalog } from "@/lib/catalog-store";
import { CATALOG_LIMITS, conceptInputSchema } from "@/lib/catalog-input";
import { AppError, toErrorResponse } from "@/lib/errors";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { businessFromApi } from "@/lib/session";

export const runtime = "nodejs";

/** A concept weighs a few hundred bytes: 4 KB is plenty. */
const MAX_BODY = 4 * 1024;

export async function GET(req: NextRequest) {
  try {
    const business = await businessFromApi(req.headers);
    const concepts = await listCatalog(business.id);
    return NextResponse.json({ concepts, maximum: CATALOG_LIMITS.maxConcepts });
  } catch (err) {
    return toErrorResponse(err, "GET /api/catalogo");
  }
}

export async function POST(req: NextRequest) {
  try {
    const business = await businessFromApi(req.headers);
    const json = await readJsonLimited(req, MAX_BODY);
    const body = conceptInputSchema.safeParse(json);
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    const concept = await addConcept(business.id, body.data);
    return NextResponse.json({ concept }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err, "POST /api/catalogo");
  }
}
