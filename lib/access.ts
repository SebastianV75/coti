import { MemoryRateStore } from "./security/rate-limit";

/**
 * Cupos para mandar códigos, además del límite por IP del middleware. Evitan llenarle el buzón
 * a alguien y acotan los intentos de adivinar (3 por código).
 *
 * - Por correo + IP (estricto): un extraño que pide códigos para tu correo agota su cupo, no el tuyo.
 * - Por correo (más alto): tope de correos a un mismo buzón aunque lleguen de muchas IPs.
 * - Global: tope de códigos mandados por toda la app (cuota y reputación del correo).
 */
export const CODE_QUOTAS = { byEmailAndIp: 6, byEmail: 20, global: 1_000 } as const;
const HOUR = 3_600_000;
const byEmailAndIp = new MemoryRateStore(5_000);
const byEmail = new MemoryRateStore(5_000);
const global = new MemoryRateStore(1);

/**
 * El buzón que recibe el correo: sin `+etiqueta` y, en Gmail, sin puntos. Solo para la clave del
 * cupo; el correo se manda a la dirección tal cual la escribió la persona.
 */
export function canonicalEmail(email: string): string {
  const at = email.lastIndexOf("@");
  let local = email.slice(0, at).toLowerCase();
  let domain = email.slice(at + 1).toLowerCase();
  local = local.split("+")[0];
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  return `${local}@${domain}`;
}

export function canSendAnotherCode(email: string, ip: string) {
  const inbox = canonicalEmail(email);
  for (const [store, key, limit] of [
    [byEmailAndIp, `${inbox}|${ip}`, CODE_QUOTAS.byEmailAndIp],
    [byEmail, inbox, CODE_QUOTAS.byEmail],
    [global, "global", CODE_QUOTAS.global],
  ] as const) {
    const r = store.hitSync(key, limit, HOUR);
    if (!r.ok) return r;
  }
  return { ok: true as const, retryAfter: 0 };
}
