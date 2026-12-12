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
  rate: {
    /** POST /api/quotes: lo que gasta IA y CPU. */
    create: Quota;
    /** PATCH/PUT de estados. */
    write: Quota;
    /** GET de la API, PDF e imágenes Open Graph. */
    read: Quota;
    /** Páginas HTML y navegación RSC. */
    page: Quota;
    /** POST /api/dueno: intentos de clave del modo dueño. Estricto para frenar adivinanzas. */
    owner: Quota;
  };
  agent: {
    maxPerHour: number;
    maxPerDay: number;
    concurrency: number;
    queue: number;
    queueTimeoutMs: number;
  };
  /** Las cotizaciones de ejemplo (seed-*) no cambian de estado desde la API. */
  protectSeeds: boolean;
};

export function securityConfig(env: Record<string, string | undefined> = process.env): SecurityConfig {
  return {
    trustProxy: bool(env.COTI_TRUST_PROXY, env.NODE_ENV === "production"),
    rate: {
      create: parseQuota(env.COTI_RATE_CREATE, { limit: 8, windowMs: 10 * 60_000 }),
      write: parseQuota(env.COTI_RATE_WRITE, { limit: 30, windowMs: 10 * 60_000 }),
      read: parseQuota(env.COTI_RATE_READ, { limit: 120, windowMs: 60_000 }),
      page: parseQuota(env.COTI_RATE_PAGE, { limit: 600, windowMs: 60_000 }),
      owner: parseQuota(env.COTI_RATE_OWNER, { limit: 10, windowMs: 10 * 60_000 }),
    },
    agent: {
      maxPerHour: int(env.COTI_MAX_AGENT_RUNS_PER_HOUR, 40),
      maxPerDay: int(env.COTI_MAX_AGENT_RUNS_PER_DAY, 300),
      concurrency: int(env.COTI_AGENT_CONCURRENCY, 2, 1),
      queue: int(env.COTI_AGENT_QUEUE, 4),
      queueTimeoutMs: int(env.COTI_AGENT_QUEUE_TIMEOUT_MS, 30_000),
    },
    protectSeeds: bool(env.COTI_PROTECT_SEEDS, true),
  };
}
