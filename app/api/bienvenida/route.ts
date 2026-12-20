import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { messages } from "@/lib/zod-messages";
import { finishOnboarding } from "@/lib/business-store";
import { CATALOG_LIMITS, conceptInputSchema } from "@/lib/catalog-input";
import { importConcepts } from "@/lib/catalog-store";
import { AppError, toErrorResponse } from "@/lib/errors";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { businessFromApi } from "@/lib/session";

export const runtime = "nodejs";

const bodySchema = z.object(
  {
    concepts: z
      .array(z.unknown(), messages("Los precios deben ser una lista.", "Faltan los precios."))
      .max(CATALOG_LIMITS.maxImportRows, "Son demasiados conceptos de una vez.")
      .pipe(z.array(conceptInputSchema)),
  },
  messages("El cuerpo debe ser un objeto JSON.")
);

/** Último paso de /bienvenida: guarda los precios elegidos (puede ser ninguno) y abre la app. */
export async function POST(req: NextRequest) {
  try {
    const business = await businessFromApi(req.headers);
    const body = bodySchema.safeParse(await readJsonLimited(req, 64 * 1024));
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    const { added } = await importConcepts(business.id, body.data.concepts);
    await finishOnboarding(business.id);
    return NextResponse.json({ added: added.length });
  } catch (err) {
    return toErrorResponse(err, "POST /api/bienvenida");
  }
}
