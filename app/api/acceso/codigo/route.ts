import { NextRequest, NextResponse } from "next/server";
import { canSendAnotherCode } from "@/lib/acceso";
import { requestCodeSchema } from "@/lib/acceso-input";
import { getAuth, CODE_MINUTES } from "@/lib/auth";
import { codeEmail, sendEmail } from "@/lib/correo";
import { AppError, toErrorResponse } from "@/lib/errors";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { clientIp } from "@/lib/security/client-ip";
import { securityConfig } from "@/lib/security/config";

export const runtime = "nodejs";

/** Manda el código de acceso. Responde igual exista o no la cuenta: entrar por primera vez la crea. */
export async function POST(req: NextRequest) {
  try {
    const body = requestCodeSchema.safeParse(await readJsonLimited(req, 2 * 1024));
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    const { email } = body.data;

    const cfg = securityConfig();
    const fits = canSendAnotherCode(email, clientIp(req.headers, cfg.trustProxy, cfg.ipHeader));
    if (!fits.ok) {
      throw new AppError("Ya te mandamos varios códigos a ese correo. Usa el último o espera una hora.", 429, {
        "Retry-After": String(fits.retryAfter),
      });
    }
    const code = await getAuth().api.createVerificationOTP({ body: { email: email, type: "sign-in" } });
    await sendEmail(codeEmail(email, code, CODE_MINUTES));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err, "POST /api/acceso/codigo");
  }
}
