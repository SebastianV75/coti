import { rateStore } from "./security/postgres-rate-store";

/**
 * Quotas for sending codes, in addition to the middleware's per-IP limit. They prevent filling
 * someone's inbox and bound the guessing attempts (3 per code).
 *
 * - By email + IP (strict): a stranger who requests codes for your email exhausts their own quota, not yours.
 * - By email (higher): cap on emails to the same inbox even if they come from many IPs.
 * - Global: cap on codes sent by the whole app (email quota and reputation).
 */
export const CODE_QUOTAS = { byEmailAndIp: 6, byEmail: 20, global: 1_000 } as const;
const HOUR = 3_600_000;

/**
 * The inbox that receives the email: without `+tag` and, in Gmail, without dots. Only for the quota
 * key; the email is sent to the address exactly as the person typed it.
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

export async function canSendAnotherCode(email: string, ip: string) {
  const inbox = canonicalEmail(email);
  for (const [key, limit] of [
    [`code-email-ip:${inbox}|${ip}`, CODE_QUOTAS.byEmailAndIp],
    [`code-email:${inbox}`, CODE_QUOTAS.byEmail],
    ["code-global", CODE_QUOTAS.global],
  ] as const) {
    const r = await rateStore.hit(key, limit, HOUR);
    if (!r.ok) return r;
  }
  return { ok: true as const, retryAfter: 0 };
}
