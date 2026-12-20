import nodemailer from "nodemailer";
import { AppError } from "./errors";

/**
 * Dos formas de mandar correo. Con las dos configuradas se usa Resend.
 * - `RESEND_API_KEY`: API de Resend por HTTPS. Sirve aunque el hosting
 *   bloquee SMTP. Pide `COTI_CORREO_DE` con un dominio verificado en Resend.
 * - `SMTP_URL`: cualquier servidor SMTP: smtps://usuario:clave@servidor:465
 */

const RESEND_URL = "https://api.resend.com/emails";
const WAIT_MS = 10_000;

export type Email = { forValue: string; subject: string; text: string; html: string };

export const EMAIL_FAILED = "No pudimos mandar el correo. Revisa que esté bien escrito e inténtalo otra vez en un momento.";

export function hasEmail(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.SMTP_URL?.trim() || (env.RESEND_API_KEY?.trim() && env.COTI_CORREO_DE?.trim()));
}

async function sendViaResend(key: string, de: string, { forValue, subject, text, html }: Email): Promise<void> {
  const res = await fetch(RESEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: de, to: [forValue], subject: subject, text: text, html }),
    signal: AbortSignal.timeout(WAIT_MS),
  });
  if (!res.ok) throw new Error(`Resend respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

export async function sendEmail(email: Email): Promise<void> {
  const { forValue, subject, text, html } = email;
  const key = process.env.RESEND_API_KEY?.trim();
  const de = process.env.COTI_CORREO_DE?.trim();
  if (key && de) {
    try {
      return await sendViaResend(key, de, email);
    } catch (err) {
      console.error("[coti] no se pudo mandar el correo:", err instanceof Error ? err.message : err);
      throw new AppError(EMAIL_FAILED, 502);
    }
  }
  const url = process.env.SMTP_URL?.trim();
  if (!url) {
    if (process.env.NODE_ENV === "production") {
      console.error("[coti] falta RESEND_API_KEY con COTI_CORREO_DE, o SMTP_URL: no se puede mandar correo");
      throw new AppError("El correo de Coti no está disponible en este momento. Inténtalo más tarde.", 503);
    }
    // En tu equipo no hace falta un servidor de correo: el código sale en la terminal.
    console.info(`[coti] correo para ${forValue}: ${subject}\n${text}`);
    return;
  }
  const transport = nodemailer.createTransport(url, {
    from: de || undefined,
  });
  try {
    await transport.sendMail({ to: forValue, subject: subject, text: text, html });
  } catch (err) {
    // El error de SMTP puede traer la dirección del destinatario: solo va al log del servidor.
    console.error("[coti] no se pudo mandar el correo:", err instanceof Error ? err.message : err);
    throw new AppError(EMAIL_FAILED, 502);
  } finally {
    transport.close();
  }
}

/** Correo con el código de acceso. El código va en el asunto para copiarlo desde la notificación. */
export function codeEmail(forValue: string, code: string, minutes: number): Email {
  const notice = `Vence en ${minutes} minutos. Si no lo pediste, ignora este correo: nadie puede entrar sin el código.`;
  return {
    forValue,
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
