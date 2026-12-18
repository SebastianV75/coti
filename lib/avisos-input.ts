import { z } from "zod";
import { mensajes } from "./zod-mensajes";

/**
 * Lo que manda el navegador al activar los avisos. El `endpoint` es una dirección a la que el
 * SERVIDOR va a escribir: solo se aceptan los servicios push de los navegadores, para que nadie
 * pueda usar esta API para que Coti llame a su red interna o a otro sitio.
 */
const SERVICIOS_PUSH = [
  "fcm.googleapis.com", // Chrome, Edge en Android, Samsung Internet, Opera, Brave
  "android.googleapis.com", // suscripciones antiguas de Chrome
  "push.services.mozilla.com", // Firefox
  "push.apple.com", // Safari e iPhone
  "notify.windows.com", // Edge en Windows
];

/** Chrome Beta, Dev, Canary y Chromium usan este host. Va exacto: no se acepta todo google.com. */
const SERVIDORES_PUSH = ["jmt17.google.com"];

export function esServicioPush(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  return (
    SERVIDORES_PUSH.includes(url.hostname) ||
    SERVICIOS_PUSH.some((dominio) => url.hostname === dominio || url.hostname.endsWith(`.${dominio}`))
  );
}

const INVALIDA = "Este navegador mandó una suscripción que Coti no reconoce.";

const endpoint = z.string(mensajes(INVALIDA)).max(2048, INVALIDA).refine(esServicioPush, INVALIDA);

const llave = (bytes: number) =>
  z
    .string(mensajes(INVALIDA))
    .max(200, INVALIDA)
    .regex(/^[A-Za-z0-9_-]+={0,2}$/, INVALIDA)
    .refine((v) => Buffer.from(v, "base64url").length === bytes, INVALIDA);

export const suscripcionSchema = z.object(
  { endpoint, keys: z.object({ p256dh: llave(65), auth: llave(16) }, mensajes(INVALIDA)) },
  mensajes(INVALIDA)
);

export const bajaSchema = z.object({ endpoint }, mensajes(INVALIDA));

export type Suscripcion = z.infer<typeof suscripcionSchema>;
