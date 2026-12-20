import { APIError } from "better-auth/api";
import { NextRequest, NextResponse } from "next/server";
import { signInSchema } from "@/lib/acceso-input";
import { getAuth } from "@/lib/auth";
import { businessOfUser } from "@/lib/business-store";
import { AppError, toErrorResponse } from "@/lib/errors";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";

export const runtime = "nodejs";

const BAD_CODE: Record<string, string> = {
  INVALID_OTP: "Ese código no es correcto. Revisa el último correo que te mandamos.",
  OTP_EXPIRED: "Ese código ya venció. Pide uno nuevo.",
  TOO_MANY_ATTEMPTS: "Fueron demasiados intentos con ese código. Pide uno nuevo.",
  NO_CODE: "Ese código ya no sirve. Pide uno nuevo.",
};

/**
 * Better Auth borra el código al agotar los intentos (o al usarlo) y después responde INVALID_OTP,
 * igual que a un código equivocado. Lo que los distingue es si todavía hay uno guardado.
 */
async function reason(err: APIError, email: string): Promise<string> {
  const code = String(err.body?.code);
  if (code !== "INVALID_OTP") return code;
  const { internalAdapter } = await getAuth().$context;
  return (await internalAdapter.findVerificationValue(`sign-in-otp-${email}`)) ? code : "NO_CODE";
}

/** Cambia el código por una sesión. La primera vez crea la cuenta. */
export async function POST(req: NextRequest) {
  try {
    const body = signInSchema.safeParse(await readJsonLimited(req, 2 * 1024));
    if (!body.success) throw new AppError(firstIssue(body.error), 400);

    const { headers, response } = await getAuth()
      .api.signInEmailOTP({
        body: { email: body.data.email, otp: body.data.code },
        headers: req.headers,
        returnHeaders: true,
      })
      .catch(async (err: unknown) => {
        if (!(err instanceof APIError)) throw err;
        const code = await reason(err, body.data.email);
        const message = BAD_CODE[code];
        // 410: ese código ya no puede servir y la pantalla ofrece pedir otro.
        throw message ? new AppError(message, code === "INVALID_OTP" ? 400 : 410) : err;
      });

    const business = await businessOfUser(response.user.id);
    const res = NextResponse.json({ target: business?.onboarding ? "/" : "/bienvenida" });
    for (const c of headers.getSetCookie()) res.headers.append("set-cookie", c);
    return res;
  } catch (err) {
    return toErrorResponse(err, "POST /api/acceso/entrar");
  }
}
