import { NextRequest, NextResponse } from "next/server";
import { cabeOtroCodigo } from "@/lib/acceso";
import { pedirCodigoSchema } from "@/lib/acceso-input";
import { getAuth, MINUTOS_CODIGO } from "@/lib/auth";
import { correoDeCodigo, mandarCorreo } from "@/lib/correo";
import { AppError, toErrorResponse } from "@/lib/errors";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { clientIp } from "@/lib/security/client-ip";
import { securityConfig } from "@/lib/security/config";

export const runtime = "nodejs";

/** Manda el código de acceso. Responde igual exista o no la cuenta: entrar por primera vez la crea. */
export async function POST(req: NextRequest) {
  try {
    const body = pedirCodigoSchema.safeParse(await readJsonLimited(req, 2 * 1024));
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    const { correo } = body.data;

    const cfg = securityConfig();
    const cabe = cabeOtroCodigo(correo, clientIp(req.headers, cfg.trustProxy, cfg.ipHeader));
    if (!cabe.ok) {
      throw new AppError("Ya te mandamos varios códigos a ese correo. Usa el último o espera una hora.", 429, {
        "Retry-After": String(cabe.retryAfter),
      });
    }
    const codigo = await getAuth().api.createVerificationOTP({ body: { email: correo, type: "sign-in" } });
    await mandarCorreo(correoDeCodigo(correo, codigo, MINUTOS_CODIGO));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err, "POST /api/acceso/codigo");
  }
}
