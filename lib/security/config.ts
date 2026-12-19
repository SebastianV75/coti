/**
 * Configuración de seguridad leída de variables de entorno en cada llamada
 * (así las pruebas pueden cambiarla). Sin dependencias de Node: también corre en el middleware.
 */

export type Quota = { limit: number; windowMs: number };

/** "8/600" → 8 solicitudes por ventana de 600 segundos. Valor inválido → el de respaldo. */
export function parseQuota(raw: string | undefined, fallback: Quota): Quota {
  const m = raw?.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!m) return fallback;
  const limit = Number(m[1]);
  const seconds = Number(m[2]);
  if (!Number.isSafeInteger(limit) || !Number.isSafeInteger(seconds) || seconds <= 0) return fallback;
  return { limit, windowMs: seconds * 1000 };
}

function int(raw: string | undefined, fallback: number, min = 0): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= min ? n : fallback;
}

function bool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === "") return fallback;
  return /^(1|true|yes|si|sí|on)$/i.test(raw.trim());
}

export type SecurityConfig = {
  /** Si se confía en x-real-ip / x-forwarded-for (solo detrás de un proxy que los reescribe). */
  trustProxy: boolean;
  /** Única cabecera de la que se toma la IP, si el proxy usa una propia (Cloudflare). */
  ipHeader?: string;
  rate: {
    /** POST /api/quotes: lo que gasta IA y CPU. */
    create: Quota;
    /** PATCH/PUT de estados. */
    write: Quota;
    /** Pedir el código por correo y entrar: manda correos y admite intentos de adivinar. */
    access: Quota;
    /** GET de la API, PDF e imágenes Open Graph. */
    read: Quota;
    /** Páginas HTML y navegación RSC. */
    page: Quota;
  };
  agent: {
    /** Tope de cada negocio en 24 horas y por hora. maxPerHour y maxPerDay son de toda la app. */
    maxPerBusinessDay: number;
    maxPerBusinessHour: number;
    /** Tope en 24 horas de un negocio nuevo (menos de 7 días). */
    maxPerNewBusinessDay: number;
    /** Porcentaje de maxPerHour y maxPerDay que pueden usar entre todos los negocios nuevos. */
    newBusinessPct: number;
    maxPerHour: number;
    maxPerDay: number;
    concurrency: number;
    queue: number;
    /** Corridas activas más en cola de un mismo negocio. */
    perBusinessSlots: number;
    queueTimeoutMs: number;
  };
};

export function securityConfig(env: Record<string, string | undefined> = process.env): SecurityConfig {
  return {
    trustProxy: bool(env.COTI_TRUST_PROXY, env.NODE_ENV === "production"),
    ipHeader: env.COTI_CABECERA_IP?.trim().toLowerCase() || undefined,
    rate: {
      create: parseQuota(env.COTI_RATE_CREATE, { limit: 8, windowMs: 10 * 60_000 }),
      write: parseQuota(env.COTI_RATE_WRITE, { limit: 120, windowMs: 10 * 60_000 }),
      access: parseQuota(env.COTI_RATE_ACCESS, { limit: 20, windowMs: 10 * 60_000 }),
      read: parseQuota(env.COTI_RATE_READ, { limit: 120, windowMs: 60_000 }),
      page: parseQuota(env.COTI_RATE_PAGE, { limit: 600, windowMs: 60_000 }),
    },
    agent: {
      maxPerBusinessDay: int(env.COTI_MAX_AGENT_RUNS_PER_BUSINESS_DAY, 30),
      maxPerBusinessHour: int(env.COTI_MAX_AGENT_RUNS_PER_BUSINESS_HOUR, 10),
      maxPerNewBusinessDay: int(env.COTI_MAX_AGENT_RUNS_PER_NEW_BUSINESS_DAY, 10),
      newBusinessPct: Math.min(100, int(env.COTI_AGENT_NEW_BUSINESS_PCT, 50)),
      maxPerHour: int(env.COTI_MAX_AGENT_RUNS_PER_HOUR, 40),
      maxPerDay: int(env.COTI_MAX_AGENT_RUNS_PER_DAY, 300),
      concurrency: int(env.COTI_AGENT_CONCURRENCY, 2, 1),
      queue: int(env.COTI_AGENT_QUEUE, 4),
      perBusinessSlots: int(env.COTI_AGENT_PER_BUSINESS, 2, 1),
      queueTimeoutMs: int(env.COTI_AGENT_QUEUE_TIMEOUT_MS, 30_000),
    },
  };
}
