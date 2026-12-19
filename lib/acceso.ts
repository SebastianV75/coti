import { MemoryRateStore } from "./security/rate-limit";

/**
 * Cupos para mandar códigos, además del límite por IP del middleware. Evitan llenarle el buzón
 * a alguien y acotan los intentos de adivinar (3 por código).
 *
 * - Por correo + IP (estricto): un extraño que pide códigos para tu correo agota su cupo, no el tuyo.
 * - Por correo (más alto): tope de correos a un mismo buzón aunque lleguen de muchas IPs.
 * - Global: tope de códigos mandados por toda la app (cuota y reputación del correo).
 */
export const CUPOS_CODIGO = { porCorreoEIp: 6, porCorreo: 20, global: 1_000 } as const;
const HORA = 3_600_000;
const porCorreoEIp = new MemoryRateStore(5_000);
const porCorreo = new MemoryRateStore(5_000);
const global = new MemoryRateStore(1);

/**
 * El buzón que recibe el correo: sin `+etiqueta` y, en Gmail, sin puntos. Solo para la clave del
 * cupo; el correo se manda a la dirección tal cual la escribió la persona.
 */
export function correoCanonico(correo: string): string {
  const at = correo.lastIndexOf("@");
  let local = correo.slice(0, at).toLowerCase();
  let dominio = correo.slice(at + 1).toLowerCase();
  local = local.split("+")[0];
  if (dominio === "googlemail.com") dominio = "gmail.com";
  if (dominio === "gmail.com") local = local.replace(/\./g, "");
  return `${local}@${dominio}`;
}

export function cabeOtroCodigo(correo: string, ip: string) {
  const buzon = correoCanonico(correo);
  for (const [store, clave, limite] of [
    [porCorreoEIp, `${buzon}|${ip}`, CUPOS_CODIGO.porCorreoEIp],
    [porCorreo, buzon, CUPOS_CODIGO.porCorreo],
    [global, "global", CUPOS_CODIGO.global],
  ] as const) {
    const r = store.hitSync(clave, limite, HORA);
    if (!r.ok) return r;
  }
  return { ok: true as const, retryAfter: 0 };
}
