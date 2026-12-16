import nodemailer from "nodemailer";
import { AppError } from "./errors";

/**
 * Dos formas de mandar correo. Con las dos configuradas se usa Resend.
 * - `RESEND_API_KEY`: API de Resend por HTTPS. Es la que sirve en Railway, que bloquea SMTP
 *   en sus planes Free y Hobby. Pide `COTI_CORREO_DE` con un dominio verificado en Resend.
 * - `SMTP_URL`: cualquier servidor SMTP: smtps://usuario:clave@servidor:465
 */

const RESEND_URL = "https://api.resend.com/emails";
const ESPERA_MS = 10_000;

export type Correo = { para: string; asunto: string; texto: string; html: string };

export const CORREO_FALLO = "No pudimos mandar el correo. Revisa que esté bien escrito e inténtalo otra vez en un momento.";

export function hayCorreo(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.SMTP_URL?.trim() || (env.RESEND_API_KEY?.trim() && env.COTI_CORREO_DE?.trim()));
}

async function mandarPorResend(clave: string, de: string, { para, asunto, texto, html }: Correo): Promise<void> {
  const res = await fetch(RESEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: de, to: [para], subject: asunto, text: texto, html }),
    signal: AbortSignal.timeout(ESPERA_MS),
  });
  if (!res.ok) throw new Error(`Resend respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

export async function mandarCorreo(correo: Correo): Promise<void> {
  const { para, asunto, texto, html } = correo;
  const clave = process.env.RESEND_API_KEY?.trim();
  const de = process.env.COTI_CORREO_DE?.trim();
  if (clave && de) {
    try {
      return await mandarPorResend(clave, de, correo);
    } catch (err) {
      console.error("[coti] no se pudo mandar el correo:", err instanceof Error ? err.message : err);
      throw new AppError(CORREO_FALLO, 502);
    }
  }
  const url = process.env.SMTP_URL?.trim();
  if (!url) {
    if (process.env.NODE_ENV === "production") {
      console.error("[coti] falta RESEND_API_KEY con COTI_CORREO_DE, o SMTP_URL: no se puede mandar correo");
      throw new AppError("El correo de Coti no está disponible en este momento. Inténtalo más tarde.", 503);
    }
    // En tu equipo no hace falta un servidor de correo: el código sale en la terminal.
    console.info(`[coti] correo para ${para}: ${asunto}\n${texto}`);
    return;
  }
  const transporte = nodemailer.createTransport(url, {
    from: de || undefined,
  });
  try {
    await transporte.sendMail({ to: para, subject: asunto, text: texto, html });
  } catch (err) {
    // El error de SMTP puede traer la dirección del destinatario: solo va al log del servidor.
    console.error("[coti] no se pudo mandar el correo:", err instanceof Error ? err.message : err);
    throw new AppError(CORREO_FALLO, 502);
  } finally {
    transporte.close();
  }
}

/** Correo con el código de acceso. El código va en el asunto para copiarlo desde la notificación. */
export function correoDeCodigo(para: string, codigo: string, minutos: number): Correo {
  const aviso = `Vence en ${minutos} minutos. Si no lo pediste, ignora este correo: nadie puede entrar sin el código.`;
  return {
    para,
    asunto: `${codigo} es tu código de Coti`,
    texto: `Tu código para entrar a Coti es ${codigo}.\n\n${aviso}`,
    html: `<!doctype html><html lang="es"><body style="margin:0;padding:24px;background:#f3f1eb;font-family:Arial,sans-serif;color:#111111">
<div style="max-width:420px;margin:0 auto;padding:28px;background:#ffffff;border-radius:8px">
<p style="margin:0 0 8px;font-size:16px">Tu código para entrar a Coti:</p>
<p style="margin:0 0 20px;font-size:34px;font-weight:700;letter-spacing:6px">${codigo}</p>
<p style="margin:0;font-size:14px;line-height:1.5;color:#55524b">${aviso}</p>
</div></body></html>`,
  };
}
