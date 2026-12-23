import { createHmac } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { rateLimits } from "../db/schema";
import { loggable } from "../errors";
import { MemoryRateStore, type RateResult, type RateStore } from "./rate-limit";

/** Share of hits that also delete expired rows: no cron, the table stays bounded. */
const PURGE_PROBABILITY = 0.005;

/** Deletes the counters that no longer weigh in any window. */
export async function purgeExpiredLimits(now = Date.now()): Promise<void> {
  await getDb().delete(rateLimits).where(lt(rateLimits.expiresAt, new Date(now)));
}

/**
 * Counters in Postgres: a restart or a deploy does not reset them and several instances share them.
 * Same rules as `MemoryRateStore`, in a single statement: two requests at once do not both get the last slot.
 */
export class PostgresRateStore implements RateStore {
  async hit(key: string, limit: number, windowMs: number, now = Date.now()): Promise<RateResult> {
    const start = Math.floor(now / windowMs) * windowMs;
    const rejected = { ok: false, limit, remaining: 0, retryAfter: Math.max(1, Math.ceil((start + windowMs - now) / 1000)) };
    if (limit <= 0) return rejected;

    const t = rateLimits;
    const id = createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "").update(key).digest("hex");
    // A request can arrive after another one already opened the next window: it counts in that one, it does not reopen its own.
    const current = sql`greatest(${t.windowStart}, ${start}::bigint)`;
    const count = sql`case when ${t.windowStart} >= ${start}::bigint then ${t.count} else 0 end`;
    const prev = sql`case when ${t.windowStart} >= ${start}::bigint then ${t.prevCount}
      when ${t.windowStart} = ${start - windowMs}::bigint then ${t.count} else 0 end`;
    const weight = sql`(1 - greatest(0, ${now}::bigint - ${current})::float8 / ${windowMs}::bigint)`;

    // Commits without waiting for the disk: this runs on every page view, and a Postgres crash only loses the last moments.
    // It goes in the values because they are always evaluated: a rejection also commits (it locks the row), and if it
    // waited, a flood of them from one IP would hold the connections of the whole app.
    const zero = sql`case when set_config('synchronous_commit', 'off', true) is not null then 0 end`;

    const rows = await getDb()
      .insert(t)
      .values({ key: id, windowStart: start, count: 1, prevCount: zero, expiresAt: new Date(start + 2 * windowMs) })
      .onConflictDoUpdate({
        target: t.key,
        set: { windowStart: current, count: sql`${count} + 1`, prevCount: prev, expiresAt: sql`greatest(${t.expiresAt}, excluded.expires_at)` },
        // If it does not fit, nothing is written and no row comes back.
        setWhere: sql`${count} + (${prev}) * ${weight} + 1 <= ${limit}`,
      })
      .returning({ count: t.count, prevCount: t.prevCount });

    // Nobody waits for it: this request is already counted.
    if (Math.random() < PURGE_PROBABILITY) void purgeExpiredLimits(now).catch((e) => console.error("[coti] could not clean up limits:", loggable(e)));
    if (!rows.length) return rejected;
    const used = rows[0].count + rows[0].prevCount * (1 - (now - start) / windowMs);
    return { ok: true, limit, remaining: Math.max(0, Math.floor(limit - used)), retryAfter: 0 };
  }
}

/** What a request waits for the database before counting in memory, and how long it then stays there. */
const TIMEOUT_MS = 1_000;
const RETRY_MS = 5_000;

/**
 * If the database fails or hangs, it counts in this process's memory: the site does not go down because of the limits, and
 * nobody gets unlimited attempts either. Those counts start from zero and are not carried over to Postgres.
 */
export class FallbackRateStore implements RateStore {
  private memoryUntil = 0;

  constructor(
    private readonly main: RateStore,
    private readonly memory: RateStore = new MemoryRateStore(),
    private readonly timeoutMs = TIMEOUT_MS,
    private readonly retryMs = RETRY_MS
  ) {}

  async hit(key: string, limit: number, windowMs: number, now = Date.now()): Promise<RateResult> {
    if (Date.now() < this.memoryUntil) return this.memory.hit(key, limit, windowMs, now);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`no answer in ${this.timeoutMs} ms`)), this.timeoutMs);
      });
      return await Promise.race([this.main.hit(key, limit, windowMs, now), late]);
    } catch (err) {
      if (Date.now() >= this.memoryUntil) console.error("[coti] the database cannot count the limits, counting in memory:", loggable(err));
      this.memoryUntil = Date.now() + this.retryMs;
      return this.memory.hit(key, limit, windowMs, now);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** The one the whole app uses. Each limit puts its own prefix in the key. */
export const rateStore: RateStore = new FallbackRateStore(new PostgresRateStore());
