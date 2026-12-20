import { z } from "zod";
import { messages } from "./zod-mensajes";

/**
 * Lo que manda el navegador al activar los avisos. El `endpoint` es una dirección a la que el
 * SERVIDOR va a escribir: solo se aceptan los servicios push de los navegadores, para que nadie
 * pueda usar esta API para que Coti llame a su red interna o a otro sitio.
 */
const PUSH_SERVICES = [
  "fcm.googleapis.com", // Chrome, Edge en Android, Samsung Internet, Opera, Brave
  "android.googleapis.com", // suscripciones antiguas de Chrome
  "push.services.mozilla.com", // Firefox
  "push.apple.com", // Safari e iPhone
  "notify.windows.com", // Edge en Windows
];

/** Chrome Beta, Dev, Canary y Chromium usan este host. Va exacto: no se acepta todo google.com. */
const PUSH_SERVERS = ["jmt17.google.com"];

export function isPushService(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  return (
    PUSH_SERVERS.includes(url.hostname) ||
    PUSH_SERVICES.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`))
  );
}

const INVALID = "Este navegador mandó una suscripción que Coti no reconoce.";

const endpoint = z.string(messages(INVALID)).max(2048, INVALID).refine(isPushService, INVALID);

const apiKey = (bytes: number) =>
  z
    .string(messages(INVALID))
    .max(200, INVALID)
    .regex(/^[A-Za-z0-9_-]+={0,2}$/, INVALID)
    .refine((v) => Buffer.from(v, "base64url").length === bytes, INVALID);

export const subscriptionSchema = z.object(
  { endpoint, keys: z.object({ p256dh: apiKey(65), auth: apiKey(16) }, messages(INVALID)) },
  messages(INVALID)
);

export const unsubscribeSchema = z.object({ endpoint }, messages(INVALID));

export type Subscription = z.infer<typeof subscriptionSchema>;
