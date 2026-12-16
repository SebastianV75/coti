/**
 * IP del cliente para el límite de tasa.
 *
 * Criterio: las cabeceras x-real-ip / x-forwarded-for las puede escribir cualquiera,
 * así que solo se usan si `trustProxy` es true, es decir, cuando la app corre detrás
 * de un proxy que las reescribe (Railway, Vercel, Tailscale Funnel). Se prefiere
 * x-real-ip (el proxy la fija con la IP que vio) y si no está, el primer valor de
 * x-forwarded-for. Sin proxy de confianza, todos comparten la clave "direct" y el
 * límite global sigue protegiendo.
 *
 * Cloudflare no reescribe esas dos: deja pasar la x-real-ip del visitante y agrega la IP al
 * final de x-forwarded-for. Detrás de su túnel se define `COTI_CABECERA_IP=cf-connecting-ip`,
 * que sí fija Cloudflare, y entonces solo se lee esa.
 *
 * IPv6 se agrupa por /64: un atacante suele controlar un /64 entero y podría
 * rotar direcciones para saltarse el límite.
 */

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const IPV6 = /^[0-9a-f:]+$/i;

export function normalizeIp(raw: string): string | null {
  let ip = raw.trim();
  if (!ip) return null;
  // "[2001:db8::1]:443" o "1.2.3.4:5678"
  const bracket = ip.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracket) ip = bracket[1];
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) ip = ip.split(":")[0];
  ip = ip.replace(/%.*$/, ""); // zona de IPv6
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
