import { asc, eq, gt, sql } from "drizzle-orm";
import { getDb } from "../db/cliente";
import { corridas, negocios } from "../db/esquema";
import { AppError } from "../errors";
import { securityConfig } from "./config";

/**
 * Protege las corridas del agente (transcripción + IA + PDF):
 * - Tope de gasto: por negocio en 24 horas y por hora, y de toda la app por hora y por día. Los
 *   negocios nuevos (menos de 7 días) tienen un tope diario menor y, entre todos, solo pueden
 *   usar una parte del tope de la app: cuentas recién creadas no lo agotan para los demás.
 *   Se cuenta en Postgres, así un reinicio o un deploy no lo pone en ceros.
 * - Concurrencia: pocas corridas a la vez y una cola corta con tiempo máximo de espera,
 *   para que la transcripción no sature la máquina, con tope de lugares por negocio para que
 *   uno solo no acapare los lugares ni la cola. Es por proceso a propósito.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Un negocio con menos de esto desde su alta cuenta como nuevo (sin historial). */
export const NEGOCIO_NUEVO_MS = 7 * DAY;

type Alcance = "business" | "businessHour" | "hour" | "day";
export type Reservation = { ok: true } | { ok: false; scope: Alcance; retryAfter: number };
export type RunLimits = {
  perBusinessDay: number;
  perHour: number;
  perDay: number;
  /** Tope de cada negocio por hora: una parte pequeña de perHour. */
  perBusinessHour?: number;
  /** Tope diario de un negocio nuevo, menor que perBusinessDay. */
  perNewBusinessDay?: number;
  /** Fracción (0–1) de perHour y perDay que pueden usar entre todos los negocios nuevos. */
  newBusinessShare?: number;
};

/** Comprueba los topes y, si caben, apunta una corrida en la misma transacción. */
export async function reservarCorrida(negocioId: string, limits: RunLimits, now = new Date()): Promise<Reservation> {
  return getDb().transaction(async (tx) => {
    // Candado hasta el fin de la transacción: dos corridas a la vez no pasan juntas el último lugar.
    await tx.execute(sql`select pg_advisory_xact_lock(7264842)`);
    const filas = await tx
      .select({ negocioId: corridas.negocioId, t: corridas.createdAt, alta: negocios.createdAt })
      .from(corridas)
      .innerJoin(negocios, eq(negocios.id, corridas.negocioId))
      .where(gt(corridas.createdAt, new Date(now.getTime() - DAY)))
      .orderBy(asc(corridas.createdAt));
    const [propio] = await tx.select({ alta: negocios.createdAt }).from(negocios).where(eq(negocios.id, negocioId));
    const esNuevo = (alta: Date) => now.getTime() - alta.getTime() < NEGOCIO_NUEVO_MS;
    const nuevo = !propio || esNuevo(propio.alta);

    const enHora = (t: number) => t > now.getTime() - HOUR;
    const dia = filas.map((f) => f.t.getTime());
    const hora = dia.filter(enHora);
    const propias = filas.filter((f) => f.negocioId === negocioId).map((f) => f.t.getTime());
    const deNuevos = filas.filter((f) => esNuevo(f.alta)).map((f) => f.t.getTime());

    const topes: [Alcance, number[], number, number][] = [
      ["business", propias, nuevo ? Math.min(limits.perBusinessDay, limits.perNewBusinessDay ?? Infinity) : limits.perBusinessDay, DAY],
      ["businessHour", propias.filter(enHora), limits.perBusinessHour ?? Infinity, HOUR],
      ["day", dia, limits.perDay, DAY],
      ["hour", hora, limits.perHour, HOUR],
    ];
    // Lo que queda fuera de la parte de los nuevos es para los negocios con historial.
    if (nuevo && limits.newBusinessShare !== undefined) {
      topes.push(
        ["day", deNuevos, Math.floor(limits.perDay * limits.newBusinessShare), DAY],
        ["hour", deNuevos.filter(enHora), Math.floor(limits.perHour * limits.newBusinessShare), HOUR]
      );
    }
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

/** Semáforo con cola limitada, tiempo máximo de espera y tope de lugares (activos + en cola) por dueño. */
export class Semaphore {
  private active = 0;
  private waiting: { resolve: (release: () => void) => void; timer: ReturnType<typeof setTimeout>; owner?: string }[] = [];
  private porDueno = new Map<string, number>();

  get running(): number {
    return this.active;
  }
  get queued(): number {
    return this.waiting.length;
  }

  /**
   * Devuelve una función para liberar el lugar, o null si la cola está llena, se acabó la espera
   * o `owner` ya tiene `maxPerOwner` corridas activas o en cola.
   */
  acquire(max: number, maxQueue: number, timeoutMs: number, owner?: string, maxPerOwner = Infinity): Promise<(() => void) | null> {
    if (owner !== undefined && (this.porDueno.get(owner) ?? 0) >= maxPerOwner) return Promise.resolve(null);
    if (this.active < max) {
      this.active++;
      this.sumar(owner, 1);
      return Promise.resolve(this.releaser(owner));
    }
    if (this.waiting.length >= maxQueue) return Promise.resolve(null);
    this.sumar(owner, 1);
    return new Promise((resolve) => {
      const entry = {
        resolve,
        owner,
        timer: setTimeout(() => {
          this.waiting = this.waiting.filter((w) => w !== entry);
          this.sumar(owner, -1);
          resolve(null);
        }, timeoutMs),
      };
      this.waiting.push(entry);
    });
  }

  private sumar(owner: string | undefined, n: number) {
    if (owner === undefined) return;
    const v = (this.porDueno.get(owner) ?? 0) + n;
    if (v > 0) this.porDueno.set(owner, v);
    else this.porDueno.delete(owner);
  }

  private releaser(owner: string | undefined): () => void {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.sumar(owner, -1);
      const next = this.waiting.shift();
      if (next) {
        clearTimeout(next.timer);
        next.resolve(this.releaser(next.owner)); // el lugar pasa directo al siguiente
      } else {
        this.active--;
      }
    };
  }
}

export const BUDGET_MESSAGE: Record<Alcance, string> = {
  business: "Llegaste al máximo de cotizaciones con IA por día. Mañana puedes armar más; las que ya tienes siguen disponibles.",
  businessHour: "Llegaste al máximo de cotizaciones con IA por hora. Vuelve a intentarlo en un rato; las que ya tienes siguen disponibles.",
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

  const release = await semaforo().acquire(agent.concurrency, agent.queue, agent.queueTimeoutMs, negocioId, agent.perBusinessSlots);
  if (!release) throw new AppError(BUSY_MESSAGE, 503, { "Retry-After": "30" });

  try {
    const r = await reservarCorrida(negocioId, {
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
