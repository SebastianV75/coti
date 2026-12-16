import { asc, gt, sql } from "drizzle-orm";
import { getDb } from "../db/cliente";
import { corridas } from "../db/esquema";
import { AppError } from "../errors";
import { securityConfig } from "./config";

/**
 * Protege las corridas del agente (transcripción + IA + PDF):
 * - Tope de gasto: por negocio en 24 horas, y de toda la app por hora y por día. Se cuenta
 *   en Postgres, así un reinicio o un deploy no lo pone en ceros.
 * - Concurrencia: pocas corridas a la vez y una cola corta con tiempo máximo de espera,
 *   para que la transcripción no sature la máquina. Es por proceso a propósito.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type Alcance = "business" | "hour" | "day";
export type Reservation = { ok: true } | { ok: false; scope: Alcance; retryAfter: number };
export type RunLimits = { perBusinessDay: number; perHour: number; perDay: number };

/** Comprueba los topes y, si caben, apunta una corrida en la misma transacción. */
export async function reservarCorrida(negocioId: string, limits: RunLimits, now = new Date()): Promise<Reservation> {
  return getDb().transaction(async (tx) => {
    // Candado hasta el fin de la transacción: dos corridas a la vez no pasan juntas el último lugar.
    await tx.execute(sql`select pg_advisory_xact_lock(7264842)`);
    const filas = await tx
      .select({ negocioId: corridas.negocioId, t: corridas.createdAt })
      .from(corridas)
      .where(gt(corridas.createdAt, new Date(now.getTime() - DAY)))
      .orderBy(asc(corridas.createdAt));
    const dia = filas.map((f) => f.t.getTime());
    const hora = dia.filter((t) => t > now.getTime() - HOUR);
    const propias = filas.filter((f) => f.negocioId === negocioId).map((f) => f.t.getTime());

    const topes: [Alcance, number[], number, number][] = [
      ["business", propias, limits.perBusinessDay, DAY],
      ["day", dia, limits.perDay, DAY],
      ["hour", hora, limits.perHour, HOUR],
    ];
    for (const [scope, runs, max, ventana] of topes) {
      if (runs.length >= max) {
        return { ok: false, scope, retryAfter: secondsUntil(runs, runs.length - max, ventana, now.getTime()) };
      }
    }
    await tx.insert(corridas).values({ negocioId, createdAt: now });
    return { ok: true };
  });
}

/** Segundos hasta que la corrida `index` (en orden cronológico) salga de la ventana. */
function secondsUntil(runs: number[], index: number, windowMs: number, now: number): number {
  const t = runs[Math.max(0, index)] ?? now;
  return Math.max(1, Math.ceil((t + windowMs - now) / 1000));
}

/** Semáforo con cola limitada y tiempo máximo de espera. */
export class Semaphore {
  private active = 0;
  private waiting: { resolve: (release: () => void) => void; timer: ReturnType<typeof setTimeout> }[] = [];

  get running(): number {
    return this.active;
  }
  get queued(): number {
    return this.waiting.length;
  }

  /** Devuelve una función para liberar el lugar, o null si la cola está llena o se acabó la espera. */
  acquire(max: number, maxQueue: number, timeoutMs: number): Promise<(() => void) | null> {
    if (this.active < max) {
      this.active++;
      return Promise.resolve(this.releaser());
    }
    if (this.waiting.length >= maxQueue) return Promise.resolve(null);
    return new Promise((resolve) => {
      const entry = {
        resolve,
        timer: setTimeout(() => {
          this.waiting = this.waiting.filter((w) => w !== entry);
          resolve(null);
        }, timeoutMs),
      };
      this.waiting.push(entry);
    });
  }

  private releaser(): () => void {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const next = this.waiting.shift();
      if (next) {
        clearTimeout(next.timer);
        next.resolve(this.releaser()); // el lugar pasa directo al siguiente
      } else {
        this.active--;
      }
    };
  }
}

export const BUDGET_MESSAGE: Record<Alcance, string> = {
  business: "Llegaste al máximo de cotizaciones con IA por día. Mañana puedes armar más; las que ya tienes siguen disponibles.",
  hour: "Coti está recibiendo muchas cotizaciones y pausó la IA un momento. Vuelve a intentarlo en unos minutos.",
  day: "Coti llegó a su límite de cotizaciones con IA de hoy. Vuelve a intentarlo más tarde.",
};

export const BUSY_MESSAGE =
  "Coti está armando otras cotizaciones en este momento. Espera un minuto y vuelve a intentarlo.";

// En globalThis para que todas las copias del módulo (y la recarga en desarrollo) compartan el semáforo.
const KEY = Symbol.for("coti.security.semaforo");
type GlobalConSemaforo = typeof globalThis & { [KEY]?: Semaphore };

export function semaforo(): Semaphore {
  return ((globalThis as GlobalConSemaforo)[KEY] ??= new Semaphore());
}

/**
 * Corre `fn` respetando el tope de gasto y la concurrencia.
 * Lanza AppError 429 (tope) o 503 (ocupado) con Retry-After y un mensaje en español.
 * La corrida se cuenta cuando obtiene lugar, aunque luego falle: la IA pudo cobrar igual.
 */
export async function guardAgentRun<T>(negocioId: string, fn: () => Promise<T>): Promise<T> {
  const { agent } = securityConfig();

  const release = await semaforo().acquire(agent.concurrency, agent.queue, agent.queueTimeoutMs);
  if (!release) throw new AppError(BUSY_MESSAGE, 503, { "Retry-After": "30" });

  try {
    const r = await reservarCorrida(negocioId, {
      perBusinessDay: agent.maxPerBusinessDay,
      perHour: agent.maxPerHour,
      perDay: agent.maxPerDay,
    });
    if (!r.ok) throw new AppError(BUDGET_MESSAGE[r.scope], 429, { "Retry-After": String(r.retryAfter) });
    return await fn();
  } finally {
    release();
  }
}
