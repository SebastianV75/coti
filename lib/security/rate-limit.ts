/**
 * Rate limit with an approximate sliding window (two weighted fixed windows):
 * O(1) memory per key and no double bursts at the window edge.
 *
 * The app counts in Postgres (postgres-rate-store.ts). The process memory is what it falls back to when the
 * database does not answer: both apply the same rules.
 */

export type RateResult = {
  ok: boolean;
  limit: number;
  remaining: number;
  /** Suggested seconds before retrying (only if ok = false). */
  retryAfter: number;
};

export interface RateStore {
  /** Counts an attempt for `key` if it fits in the limit; returns the result. */
  hit(key: string, limit: number, windowMs: number, now?: number): Promise<RateResult>;
}

type Entry = { windowStart: number; windowMs: number; count: number; prevCount: number };

export class MemoryRateStore implements RateStore {
  private entries = new Map<string, Entry>();
  private calls = 0;

  constructor(private readonly maxKeys = 20_000) {}

  get size(): number {
    return this.entries.size;
  }

  async hit(key: string, limit: number, windowMs: number, now = Date.now()): Promise<RateResult> {
    return this.hitSync(key, limit, windowMs, now);
  }

  hitSync(key: string, limit: number, windowMs: number, now = Date.now()): RateResult {
    if (++this.calls % 500 === 0 || this.entries.size > this.maxKeys) this.prune(now);

    const windowStart = Math.floor(now / windowMs) * windowMs;
    let e = this.entries.get(key);
    if (!e) {
      e = { windowStart, windowMs, count: 0, prevCount: 0 };
      this.entries.set(key, e);
    } else if (e.windowStart !== windowStart) {
      e.prevCount = windowStart - e.windowStart === windowMs ? e.count : 0;
      e.count = 0;
      e.windowStart = windowStart;
    }

    const elapsed = (now - windowStart) / windowMs;
    const estimate = e.prevCount * (1 - elapsed) + e.count;
    if (limit <= 0 || estimate + 1 > limit) {
      const toWindowEnd = Math.ceil((windowStart + windowMs - now) / 1000);
      return { ok: false, limit, remaining: 0, retryAfter: Math.max(1, toWindowEnd) };
    }
    e.count++;
    return { ok: true, limit, remaining: Math.max(0, Math.floor(limit - estimate - 1)), retryAfter: 0 };
  }

  /** Deletes keys that no longer weigh in their window (each key with its own: 1 min, 10 min…). */
  private prune(now: number) {
    for (const [k, e] of this.entries) {
      const cutoff = Math.floor(now / e.windowMs) * e.windowMs - e.windowMs;
      if (e.windowStart < cutoff) this.entries.delete(k);
    }
    // If there are still too many (attack with many IPs), the oldest are dropped.
    if (this.entries.size > this.maxKeys) {
      const extra = this.entries.size - this.maxKeys;
      let i = 0;
      for (const k of this.entries.keys()) {
        if (i++ >= extra) break;
        this.entries.delete(k);
      }
    }
  }
}
