import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { mensajes } from "@/lib/zod-mensajes";
import { terminarBienvenida } from "@/lib/business-store";
import { CATALOG_LIMITS, conceptoInputSchema } from "@/lib/catalog-input";
import { importConcepts } from "@/lib/catalog-store";
import { AppError, toErrorResponse } from "@/lib/errors";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { negocioDeApi } from "@/lib/sesion";

export const runtime = "nodejs";

const bodySchema = z.object(
  {
    conceptos: z
      .array(z.unknown(), mensajes("Los precios deben ser una lista.", "Faltan los precios."))
      .max(CATALOG_LIMITS.maxFilasImportacion, "Son demasiados conceptos de una vez.")
      .pipe(z.array(conceptoInputSchema)),
  },
  mensajes("El cuerpo debe ser un objeto JSON.")
);

/** Último paso de /bienvenida: guarda los precios elegidos (puede ser ninguno) y abre la app. */
export async function POST(req: NextRequest) {
  try {
    const negocio = await negocioDeApi(req.headers);
    const body = bodySchema.safeParse(await readJsonLimited(req, 64 * 1024));
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    const { agregados } = await importConcepts(negocio.id, body.data.conceptos);
    await terminarBienvenida(negocio.id);
    return NextResponse.json({ agregados: agregados.length });
  } catch (err) {
    return toErrorResponse(err, "POST /api/bienvenida");
  }
}
