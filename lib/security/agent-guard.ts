import { eq, lt, sql, type SQL } from "drizzle-orm";
import { getDb } from "../db/client";
import { runs, businesses } from "../db/schema";
import { AiKeyError, AppError, VoiceError, loggable } from "../errors";
import { groqConfigured } from "../stt/groq";
import { securityConfig } from "./config";

/**
 * Protects the agent runs (transcription + AI + PDF):
 * - Spending cap: per business over 24 hours and per hour, and for the whole app per hour and per day. New
 *   businesses (under 7 days) have a lower daily cap and, all together, can only
 *   use a part of the app's cap: newly created accounts do not exhaust it for the others.
 *   It is counted in Postgres, so a restart or a deploy does not reset it to zero.
 * - Concurrency: few runs at once and a short queue with a maximum wait time,
 *   so a burst does not use up the AI services, with a cap of slots per business so that
 *   a single one does not hog the slots or the queue. It is per process on purpose.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A business with less than this since sign-up counts as new (no history). */
export const NEW_BUSINESS_MS = 7 * DAY;

type Scope = "business" | "businessHour" | "hour" | "day";
export type Reservation = { ok: true; id: number } | { ok: false; scope: Scope; retryAfter: number };
export type RunLimits = {
  perBusinessDay: number;
  perHour: number;
  perDay: number;
  /** Each business's cap per hour: a small part of perHour. */
  perBusinessHour?: number;
  /** Daily cap of a new business, lower than perBusinessDay. */
  perNewBusinessDay?: number;
  /** Fraction (0–1) of perHour and perDay that all new businesses together can use. */
  newBusinessShare?: number;
};

/** Runs older than this are useless for the caps (the longest window is a day) and are deleted. */
const KEEP_RUNS_MS = 2 * DAY;
/** Share of reservations that also clean up old runs: no cron, the table stays bounded. */
const PURGE_PROBABILITY = 0.02;

type Window = { n: number; oldest: number | null };

/** Deletes the runs the caps no longer read. */
export async function purgeOldRuns(now = new Date()): Promise<void> {
  await getDb().delete(runs).where(lt(runs.createdAt, new Date(now.getTime() - KEEP_RUNS_MS)));
}

/** Checks the caps and, if they fit, records a run in the same transaction. */
export async function reserveRun(businessId: string, limits: RunLimits, now = new Date()): Promise<Reservation> {
  const result = await getDb().transaction(async (tx) => {
    // Lock until the end of the transaction: two runs at once do not both get the last slot.
    await tx.execute(sql`select pg_advisory_xact_lock(7264842)`);
    const nowMs = now.getTime();
    const iso = (ms: number) => sql`${new Date(ms).toISOString()}::timestamptz`;
    const hourAgo = iso(nowMs - HOUR);
    const newSince = iso(nowMs - NEW_BUSINESS_MS);
    const mine = sql`r.business_id = ${businessId}`;
    const lastHour = sql`r.created_at > ${hourAgo}`;
    const isNew = sql`b.created_at > ${newSince}`;
    // Count and oldest run of each window; the oldest one says when the window frees up.
    const win = (name: string, cond: SQL) => sql`
      count(*) filter (where ${cond})::int as ${sql.raw(name + "_n")},
      extract(epoch from min(r.created_at) filter (where ${cond})) * 1000 as ${sql.raw(name + "_min")}`;
    const q = await tx.execute(sql`
      select ${win("day", sql`true`)}, ${win("hour", lastHour)},
        ${win("own", mine)}, ${win("own_hour", sql`${mine} and ${lastHour}`)},
        ${win("new_day", isNew)}, ${win("new_hour", sql`${isNew} and ${lastHour}`)}
      from runs r join businesses b on b.id = r.business_id
      where r.created_at > ${iso(nowMs - DAY)}`);
    const row = q.rows[0] as Record<string, number | string | null>;
    const w = (name: string): Window => ({ n: Number(row[name + "_n"]), oldest: row[name + "_min"] == null ? null : Number(row[name + "_min"]) });

    const [own] = await tx.select({ created: businesses.createdAt }).from(businesses).where(eq(businesses.id, businessId));
    const isNewBusiness = !own || nowMs - own.created.getTime() < NEW_BUSINESS_MS;

    const caps: [Scope, Window, number, number][] = [
      ["business", w("own"), isNewBusiness ? Math.min(limits.perBusinessDay, limits.perNewBusinessDay ?? Infinity) : limits.perBusinessDay, DAY],
      ["businessHour", w("own_hour"), limits.perBusinessHour ?? Infinity, HOUR],
      ["day", w("day"), limits.perDay, DAY],
      ["hour", w("hour"), limits.perHour, HOUR],
    ];
    // What is left outside the new businesses' share is for businesses with history.
    if (isNewBusiness && limits.newBusinessShare !== undefined) {
      caps.push(
        ["day", w("new_day"), Math.floor(limits.perDay * limits.newBusinessShare), DAY],
        ["hour", w("new_hour"), Math.floor(limits.perHour * limits.newBusinessShare), HOUR]
      );
    }
    for (const [scope, { n, oldest }, max, window] of caps) {
      // shortcut: retryAfter uses the oldest run; if the cap was lowered below the current count it may be early.
      if (n >= max) return { ok: false as const, scope, retryAfter: Math.max(1, Math.ceil(((oldest ?? nowMs) + window - nowMs) / 1000)) };
    }
    const [run] = await tx.insert(runs).values({ businessId, createdAt: now }).returning({ id: runs.id });
    return { ok: true as const, id: run.id };
  });
  if (Math.random() < PURGE_PROBABILITY) await purgeOldRuns(now).catch((e) => console.error("[coti] could not clean up runs:", loggable(e)));
  return result;
}

/** Semaphore with a limited queue, maximum wait time and cap of slots (active + queued) per owner. */
export class Semaphore {
  private active = 0;
  private waiting: { resolve: (release: () => void) => void; timer: ReturnType<typeof setTimeout>; owner?: string }[] = [];
  private byOwner = new Map<string, number>();

  get running(): number {
    return this.active;
  }
  get queued(): number {
    return this.waiting.length;
  }

  /**
   * Returns a function to release the slot, or null if the queue is full, the wait ran out
   * or `owner` already has `maxPerOwner` runs active or queued.
   */
  acquire(max: number, maxQueue: number, timeoutMs: number, owner?: string, maxPerOwner = Infinity): Promise<(() => void) | null> {
    if (owner !== undefined && (this.byOwner.get(owner) ?? 0) >= maxPerOwner) return Promise.resolve(null);
    if (this.active < max) {
      this.active++;
      this.sumUp(owner, 1);
      return Promise.resolve(this.releaser(owner));
    }
    if (this.waiting.length >= maxQueue) return Promise.resolve(null);
    this.sumUp(owner, 1);
    return new Promise((resolve) => {
      const entry = {
        resolve,
        owner,
        timer: setTimeout(() => {
          this.waiting = this.waiting.filter((w) => w !== entry);
          this.sumUp(owner, -1);
          resolve(null);
        }, timeoutMs),
      };
      this.waiting.push(entry);
    });
  }

  private sumUp(owner: string | undefined, n: number) {
    if (owner === undefined) return;
    const v = (this.byOwner.get(owner) ?? 0) + n;
    if (v > 0) this.byOwner.set(owner, v);
    else this.byOwner.delete(owner);
  }

  private releaser(owner: string | undefined): () => void {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.sumUp(owner, -1);
      const next = this.waiting.shift();
      if (next) {
        clearTimeout(next.timer);
        next.resolve(this.releaser(next.owner)); // the slot passes directly to the next one
      } else {
        this.active--;
      }
    };
  }
}

/** The same cap covers making quotes and reading prices from a photo or a dictation. */
export const BUDGET_MESSAGE: Record<Scope, string> = {
  business: "Llegaste al máximo de usos de la IA por día. Mañana puedes seguir; tus cotizaciones y tus precios siguen disponibles.",
  businessHour: "Llegaste al máximo de usos de la IA por hora. Vuelve a intentarlo en un rato; tus cotizaciones y tus precios siguen disponibles.",
  hour: "Coti está recibiendo muchas solicitudes y pausó la IA un momento. Vuelve a intentarlo en unos minutos.",
  day: "Coti llegó a su límite de uso de la IA de hoy. Vuelve a intentarlo más tarde.",
};

export const BUSY_MESSAGE =
  "Coti está atendiendo otras solicitudes en este momento. Espera un minuto y vuelve a intentarlo.";

// On globalThis so that all copies of the module (and the reload in development) share the semaphore.
const KEY = Symbol.for("coti.security.semaphore");
type GlobalWithSemaphore = typeof globalThis & { [KEY]?: Semaphore };

export function semaphore(): Semaphore {
  return ((globalThis as GlobalWithSemaphore)[KEY] ??= new Semaphore());
}

/**
 * Runs `fn` respecting the spending cap and concurrency.
 * Throws AppError 429 (cap) or 503 (busy) with Retry-After and a message in Spanish.
 * The run is counted when it gets a slot, even if it fails afterwards: the AI may have charged anyway.
 * Groq counts too, whatever it answers. It is only given back when what failed is Coti's setup and not the job:
 * there is no Groq key (nobody was called) or Claude refused the key (it does not charge for that, and
 * `checkRefusedKey` keeps the next voice notes from reaching Groq).
 */
export async function guardAgentRun<T>(businessId: string, fn: () => Promise<T>): Promise<T> {
  const { agent } = securityConfig();

  const release = await semaphore().acquire(agent.concurrency, agent.queue, agent.queueTimeoutMs, businessId, agent.perBusinessSlots);
  if (!release) throw new AppError(BUSY_MESSAGE, 503, { "Retry-After": "30" });

  try {
    const r = await reserveRun(businessId, {
      perBusinessDay: agent.maxPerBusinessDay,
      perHour: agent.maxPerHour,
      perDay: agent.maxPerDay,
      perBusinessHour: agent.maxPerBusinessHour,
      perNewBusinessDay: agent.maxPerNewBusinessDay,
      newBusinessShare: agent.newBusinessPct / 100,
    });
    if (!r.ok) throw new AppError(BUDGET_MESSAGE[r.scope], 429, { "Retry-After": String(r.retryAfter) });
    return await fn().catch(async (err) => {
      if (err instanceof AiKeyError || (err instanceof VoiceError && !groqConfigured())) {
        await getDb().delete(runs).where(eq(runs.id, r.id)).catch((e) => console.error("[coti] could not give back a run:", loggable(e)));
      }
      throw err;
    });
  } finally {
    release();
  }
}
