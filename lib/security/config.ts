/**
 * Security configuration read from environment variables on every call
 * (so tests can change it). No Node dependencies: it also runs in the middleware.
 */

export type Quota = { limit: number; windowMs: number };

/** "8/600" → 8 requests per window of 600 seconds. Invalid value → the fallback one. */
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
  /** Whether x-real-ip / x-forwarded-for are trusted (only behind a proxy that rewrites them). */
  trustProxy: boolean;
  /** The only header the IP is taken from, if the proxy uses its own (Cloudflare). */
  ipHeader?: string;
  rate: {
    /** POST /api/quotes: what spends AI and CPU. */
    create: Quota;
    /** PATCH/PUT of statuses. */
    write: Quota;
    /** Requesting the code by email and signing in: sends emails and allows guessing attempts. */
    access: Quota;
    /** API GET, PDF and Open Graph images. */
    read: Quota;
    /** HTML pages and RSC navigation. */
    page: Quota;
  };
  agent: {
    /** Cap of each business over 24 hours and per hour. maxPerHour and maxPerDay are for the whole app. */
    maxPerBusinessDay: number;
    maxPerBusinessHour: number;
    /** Cap over 24 hours of a new business (under 7 days). */
    maxPerNewBusinessDay: number;
    /** Percentage of maxPerHour and maxPerDay that all new businesses together can use. */
    newBusinessPct: number;
    maxPerHour: number;
    maxPerDay: number;
    concurrency: number;
    queue: number;
    /** Active plus queued runs of the same business. */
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
