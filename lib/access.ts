import { MemoryRateStore } from "./security/rate-limit";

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
const byEmailAndIp = new MemoryRateStore(5_000);
const byEmail = new MemoryRateStore(5_000);
const global = new MemoryRateStore(1);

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
