import nodemailer from "nodemailer";
import { AppError } from "./errors";

/**
 * Two ways to send email. If both are configured, Resend is used.
 * - `RESEND_API_KEY`: Resend API over HTTPS. Works even if the hosting
 *   blocks SMTP. Requires `COTI_CORREO_DE` with a domain verified in Resend.
 * - `SMTP_URL`: any SMTP server: smtps://user:password@server:465
 */

const RESEND_URL = "https://api.resend.com/emails";
const WAIT_MS = 10_000;

export type Email = { to: string; subject: string; text: string; html: string };

export const EMAIL_FAILED = "No pudimos mandar el correo. Revisa que esté bien escrito e inténtalo otra vez en un momento.";

export function hasEmail(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.SMTP_URL?.trim() || (env.RESEND_API_KEY?.trim() && env.COTI_CORREO_DE?.trim()));
}

/** Why it failed, for the log. Both services may repeat the recipient's address in the error: it is removed. */
const reason = (err: unknown) =>
  (err instanceof Error ? err.message : String(err)).replace(/[^\s<>"'`(),;:]+@[^\s<>"'`(),;:]+/g, "[correo]");

async function sendViaResend(key: string, from: string, { to, subject, text, html }: Email): Promise<void> {
  const res = await fetch(RESEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
    signal: AbortSignal.timeout(WAIT_MS),
  });
  if (!res.ok) throw new Error(`Resend responded ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

export async function sendEmail(email: Email): Promise<void> {
  const { to, subject, text, html } = email;
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.COTI_CORREO_DE?.trim();
  if (key && from) {
    try {
      return await sendViaResend(key, from, email);
    } catch (err) {
      console.error("[coti] could not send the email:", reason(err));
      throw new AppError(EMAIL_FAILED, 502);
    }
  }
  const url = process.env.SMTP_URL?.trim();
  if (!url) {
    if (process.env.NODE_ENV === "production") {
      console.error("[coti] missing RESEND_API_KEY with COTI_CORREO_DE, or SMTP_URL: cannot send email");
      throw new AppError("El correo de Coti no está disponible en este momento. Inténtalo más tarde.", 503);
    }
    // On your machine you do not need a mail server: the code is printed in the terminal.
    console.info(`[coti] email for ${to}: ${subject}\n${text}`);
    return;
  }
  const transport = nodemailer.createTransport(
    { url, connectionTimeout: WAIT_MS, greetingTimeout: WAIT_MS, socketTimeout: WAIT_MS },
    { from: from || undefined }
  );
  try {
    await transport.sendMail({ to, subject, text, html });
  } catch (err) {
    console.error("[coti] could not send the email:", reason(err));
    throw new AppError(EMAIL_FAILED, 502);
  } finally {
    transport.close();
  }
}

/** Email with the access code. The code goes in the subject so it can be copied from the notification. */
export function codeEmail(to: string, code: string, minutes: number): Email {
  const notice = `Vence en ${minutes} minutos. Si no lo pediste, ignora este correo: nadie puede entrar sin el código.`;
  return {
    to,
    subject: `${code} es tu código de Coti`,
    text: `Tu código para entrar a Coti es ${code}.\n\n${notice}`,
    html: `<!doctype html><html lang="es"><body style="margin:0;padding:24px;background:#f3f1eb;font-family:Arial,sans-serif;color:#111111">
<div style="max-width:420px;margin:0 auto;padding:28px;background:#ffffff;border-radius:8px">
<p style="margin:0 0 8px;font-size:16px">Tu código para entrar a Coti:</p>
<p style="margin:0 0 20px;font-size:34px;font-weight:700;letter-spacing:6px">${code}</p>
<p style="margin:0;font-size:14px;line-height:1.5;color:#55524b">${notice}</p>
</div></body></html>`,
  };
}
