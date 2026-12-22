import { z } from "zod";
import { messages } from "./zod-messages";

/**
 * What the browser sends when enabling notifications. The `endpoint` is an address the
 * SERVER will write to: only the browsers' push services are accepted, so nobody
 * can use this API to make Coti call their internal network or another site.
 */
const PUSH_SERVICES = [
  "fcm.googleapis.com", // Chrome, Edge on Android, Samsung Internet, Opera, Brave
  "android.googleapis.com", // old Chrome subscriptions
  "push.services.mozilla.com", // Firefox
  "push.apple.com", // Safari and iPhone
  "notify.windows.com", // Edge on Windows
];

/** Chrome Beta, Dev, Canary and Chromium use this host. It is exact: not all of google.com is accepted. */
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

const EMAIL_CHOICE = "Di si quieres los avisos por correo: true o false.";

export const emailNoticesSchema = z.object({ email: z.boolean(messages(EMAIL_CHOICE)) }, messages(EMAIL_CHOICE));

export type Subscription = z.infer<typeof subscriptionSchema>;
