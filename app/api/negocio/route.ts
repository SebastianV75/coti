import { NextRequest, NextResponse } from "next/server";
import { saveBusiness } from "@/lib/business-store";
import { AppError, toErrorResponse } from "@/lib/errors";
import { negocioInputSchema } from "@/lib/negocio-input";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { usuarioDeApi } from "@/lib/sesion";

export const runtime = "nodejs";

/** Guarda los datos del negocio de la cuenta. La primera vez (en /bienvenida) lo crea. */
export async function PUT(req: NextRequest) {
  try {
    const usuario = await usuarioDeApi(req.headers);
    const body = negocioInputSchema.safeParse(await readJsonLimited(req, 8 * 1024));
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    await saveBusiness(usuario.id, body.data);
    return NextResponse.json({ negocio: body.data });
  } catch (err) {
    return toErrorResponse(err, "PUT /api/negocio");
  }
}
