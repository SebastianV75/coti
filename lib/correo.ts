import nodemailer from "nodemailer";
import { AppError } from "./errors";

/**
 * Correo por SMTP: sirve cualquier proveedor (Gmail con contraseña de aplicación, Resend,
 * Amazon SES…). `SMTP_URL` lleva usuario y contraseña: smtps://usuario:clave@servidor:465
 */

export type Correo = { para: string; asunto: string; texto: string; html: string };

export const CORREO_FALLO = "No pudimos mandar el correo. Revisa que esté bien escrito e inténtalo otra vez en un momento.";

export function hayCorreo(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.SMTP_URL?.trim());
}

export async function mandarCorreo({ para, asunto, texto, html }: Correo): Promise<void> {
  const url = process.env.SMTP_URL?.trim();
  if (!url) {
    if (process.env.NODE_ENV === "production") {
      console.error("[coti] falta SMTP_URL: no se puede mandar correo");
      throw new AppError("El correo de Coti no está disponible en este momento. Inténtalo más tarde.", 503);
    }
    // En tu equipo no hace falta un servidor de correo: el código sale en la terminal.
    console.info(`[coti] correo para ${para}: ${asunto}\n${texto}`);
    return;
  }
  const transporte = nodemailer.createTransport(url, {
    from: process.env.COTI_CORREO_DE?.trim() || undefined,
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
