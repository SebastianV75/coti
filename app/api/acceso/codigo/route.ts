import { NextRequest, NextResponse } from "next/server";
import { canSendAnotherCode } from "@/lib/access";
import { requestCodeSchema } from "@/lib/access-input";
import { getAuth, CODE_MINUTES } from "@/lib/auth";
import { codeEmail, sendEmail } from "@/lib/email";
import { AppError, toErrorResponse } from "@/lib/errors";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { clientIp } from "@/lib/security/client-ip";
import { securityConfig } from "@/lib/security/config";

export const runtime = "nodejs";

/** Sends the access code. Responds the same whether or not the account exists: signing in for the first time creates it. */
export async function POST(req: NextRequest) {
  try {
    const body = requestCodeSchema.safeParse(await readJsonLimited(req, 2 * 1024));
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    const { email } = body.data;

    const cfg = securityConfig();
    const fits = await canSendAnotherCode(email, clientIp(req.headers, cfg.trustProxy, cfg.ipHeader));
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
