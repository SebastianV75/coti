import { asc, eq, gt, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { runs, businesses } from "../db/schema";
import { AppError } from "../errors";
import { securityConfig } from "./config";

/**
 * Protects the agent runs (transcription + AI + PDF):
 * - Spending cap: per business over 24 hours and per hour, and for the whole app per hour and per day. New
 *   businesses (under 7 days) have a lower daily cap and, all together, can only
 *   use a part of the app's cap: newly created accounts do not exhaust it for the others.
 *   It is counted in Postgres, so a restart or a deploy does not reset it to zero.
 * - Concurrency: few runs at once and a short queue with a maximum wait time,
 *   so transcription does not overload the machine, with a cap of slots per business so that
 *   a single one does not hog the slots or the queue. It is per process on purpose.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A business with less than this since sign-up counts as new (no history). */
export const NEW_BUSINESS_MS = 7 * DAY;

type Scope = "business" | "businessHour" | "hour" | "day";
export type Reservation = { ok: true } | { ok: false; scope: Scope; retryAfter: number };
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

/** Checks the caps and, if they fit, records a run in the same transaction. */
export async function reserveRun(businessId: string, limits: RunLimits, now = new Date()): Promise<Reservation> {
  return getDb().transaction(async (tx) => {
    // Lock until the end of the transaction: two runs at once do not both get the last slot.
    await tx.execute(sql`select pg_advisory_xact_lock(7264842)`);
    const rows = await tx
      .select({ businessId: runs.businessId, t: runs.createdAt, created: businesses.createdAt })
      .from(runs)
      .innerJoin(businesses, eq(businesses.id, runs.businessId))
      .where(gt(runs.createdAt, new Date(now.getTime() - DAY)))
      .orderBy(asc(runs.createdAt));
    const [own] = await tx.select({ created: businesses.createdAt }).from(businesses).where(eq(businesses.id, businessId));
    const isNew = (created: Date) => now.getTime() - created.getTime() < NEW_BUSINESS_MS;
    const isNewBusiness = !own || isNew(own.created);

    const onTime = (t: number) => t > now.getTime() - HOUR;
    const day = rows.map((f) => f.t.getTime());
    const hour = day.filter(onTime);
    const ownStarts = rows.filter((f) => f.businessId === businessId).map((f) => f.t.getTime());
    const newBusinessStarts = rows.filter((f) => isNew(f.created)).map((f) => f.t.getTime());

    const caps: [Scope, number[], number, number][] = [
      ["business", ownStarts, isNewBusiness ? Math.min(limits.perBusinessDay, limits.perNewBusinessDay ?? Infinity) : limits.perBusinessDay, DAY],
      ["businessHour", ownStarts.filter(onTime), limits.perBusinessHour ?? Infinity, HOUR],
      ["day", day, limits.perDay, DAY],
      ["hour", hour, limits.perHour, HOUR],
    ];
    // What is left outside the new businesses' share is for businesses with history.
    if (isNewBusiness && limits.newBusinessShare !== undefined) {
      caps.push(
        ["day", newBusinessStarts, Math.floor(limits.perDay * limits.newBusinessShare), DAY],
        ["hour", newBusinessStarts.filter(onTime), Math.floor(limits.perHour * limits.newBusinessShare), HOUR]
      );
    }
    for (const [scope, starts, max, window] of caps) {
      if (starts.length >= max) {
        return { ok: false, scope, retryAfter: secondsUntil(starts, starts.length - max, window, now.getTime()) };
      }
    }
    await tx.insert(runs).values({ businessId, createdAt: now });
    return { ok: true };
  });
}

/** Seconds until run `index` (in chronological order) leaves the window. */
function secondsUntil(starts: number[], index: number, windowMs: number, now: number): number {
  const t = starts[Math.max(0, index)] ?? now;
  return Math.max(1, Math.ceil((t + windowMs - now) / 1000));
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
    return await fn();
  } finally {
    release();
  }
}
