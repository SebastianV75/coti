/**
 * Client IP for the rate limit.
 *
 * Criterion: the x-real-ip / x-forwarded-for headers can be written by anyone,
 * so they are only used if `trustProxy` is true, that is, when the app runs behind
 * a proxy that rewrites them (Vercel, Tailscale Funnel). x-real-ip is preferred
 * (the proxy sets it to the IP it saw) and if it is not there, the first value of
 * x-forwarded-for. Without a trusted proxy, everyone shares the "direct" key and the
 * global limit still protects.
 *
 * Cloudflare does not rewrite those two: it lets the visitor's x-real-ip through and adds the IP at the
 * end of x-forwarded-for. Behind its tunnel `COTI_CABECERA_IP=cf-connecting-ip` is set,
 * which Cloudflare does set, and then only that one is read.
 *
 * IPv6 is grouped by /64: an attacker usually controls a whole /64 and could
 * rotate addresses to get around the limit.
 */

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const IPV6 = /^[0-9a-f:]+$/i;

export function normalizeIp(raw: string): string | null {
  let ip = raw.trim();
  if (!ip) return null;
  // "[2001:db8::1]:443" or "1.2.3.4:5678"
  const bracket = ip.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracket) ip = bracket[1];
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) ip = ip.split(":")[0];
  ip = ip.replace(/%.*$/, ""); // IPv6 zone
  const mapped = ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mapped) ip = mapped[1];

  const v4 = ip.match(IPV4);
  if (v4) return v4.slice(1).every((o) => Number(o) <= 255) ? ip : null;

  if (ip.includes(":") && IPV6.test(ip)) {
    const [head, tail] = ip.toLowerCase().split("::");
    if (ip.split("::").length > 2) return null;
    const left = head ? head.split(":") : [];
    const right = tail !== undefined && tail !== "" ? tail.split(":") : [];
    const fill = tail !== undefined ? 8 - left.length - right.length : 0;
    if (fill < 0) return null;
    const groups = [...left, ...Array(fill).fill("0"), ...right];
    if (groups.length !== 8 || groups.some((g) => g.length === 0 || g.length > 4)) return null;
    return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
  }
  return null;
}

export function clientIp(headers: Headers, trustProxy: boolean, header?: string): string {
  if (!trustProxy) return "direct";
  if (header) return normalizeIp(headers.get(header) ?? "") ?? "unknown";
  const real = headers.get("x-real-ip");
  if (real) {
    const ip = normalizeIp(real);
    if (ip) return ip;
  }
  const first = headers.get("x-forwarded-for")?.split(",")[0];
  if (first) {
    const ip = normalizeIp(first);
    if (ip) return ip;
  }
  return "unknown";
}
