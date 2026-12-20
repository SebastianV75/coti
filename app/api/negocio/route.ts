import { NextRequest, NextResponse } from "next/server";
import { saveBusiness } from "@/lib/business-store";
import { AppError, toErrorResponse } from "@/lib/errors";
import { businessInputSchema } from "@/lib/business-input";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { userFromApi } from "@/lib/session";

export const runtime = "nodejs";

/** Guarda los datos del negocio de la cuenta. La primera vez (en /bienvenida) lo crea. */
export async function PUT(req: NextRequest) {
  try {
    const user = await userFromApi(req.headers);
    const body = businessInputSchema.safeParse(await readJsonLimited(req, 8 * 1024));
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    await saveBusiness(user.id, body.data);
    return NextResponse.json({ business: body.data });
  } catch (err) {
    return toErrorResponse(err, "PUT /api/negocio");
  }
}
