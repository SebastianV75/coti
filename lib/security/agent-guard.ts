import { AppError } from "../errors";
import { securityConfig } from "./config";

/**
 * Protege las corridas del agente (transcripción + IA + PDF):
 * - Tope global de gasto: máximo de corridas por hora y por día (ventanas móviles).
 * - Concurrencia: pocas corridas a la vez y una cola corta con tiempo máximo de espera,
 *   para que la transcripción no sature la máquina.
 *
 * El tope se guarda detrás de `RunLedger` para poder cambiarlo por Redis si la app
 * corre en varias instancias. La concurrencia es por proceso a propósito: protege la CPU
 * de esta máquina.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type Reservation = { ok: true } | { ok: false; scope: "hour" | "day"; retryAfter: number };

export interface RunLedger {
  /** Comprueba los topes y, si caben, apunta una corrida en el mismo paso. */
  reserve(limits: { perHour: number; perDay: number }, now?: number): Promise<Reservation>;
}

export class MemoryRunLedger implements RunLedger {
  private runs: number[] = [];

  async reserve(limits: { perHour: number; perDay: number }, now = Date.now()): Promise<Reservation> {
    this.runs = this.runs.filter((t) => t > now - DAY);
    const lastHour = this.runs.filter((t) => t > now - HOUR);
    if (this.runs.length >= limits.perDay) {
      return { ok: false, scope: "day", retryAfter: secondsUntil(this.runs, this.runs.length - limits.perDay, DAY, now) };
    }
    if (lastHour.length >= limits.perHour) {
      return { ok: false, scope: "hour", retryAfter: secondsUntil(lastHour, lastHour.length - limits.perHour, HOUR, now) };
    }
    this.runs.push(now);
    return { ok: true };
  }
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

export const BUDGET_MESSAGE = {
  hour:
    "Coti ya armó muchas cotizaciones en la última hora y pausó la IA para cuidar el presupuesto de la demo. Vuelve a intentarlo en unos minutos; mientras, puedes revisar las cotizaciones de ejemplo.",
  day: "Coti llegó al límite de cotizaciones con IA de hoy en esta demo. Vuelve a intentarlo más tarde; mientras, puedes revisar las cotizaciones de ejemplo.",
} as const;

export const BUSY_MESSAGE =
  "Coti está armando otras cotizaciones en este momento. Espera un minuto y vuelve a intentarlo.";

type GuardState = { ledger: RunLedger; semaphore: Semaphore };

// En globalThis para que todas las copias del módulo (y la recarga en desarrollo) compartan el estado.
const KEY = Symbol.for("coti.security.agentGuard");
type GlobalWithGuard = typeof globalThis & { [KEY]?: GuardState };

export function guardState(): GuardState {
  const g = globalThis as GlobalWithGuard;
  g[KEY] ??= { ledger: new MemoryRunLedger(), semaphore: new Semaphore() };
  return g[KEY];
}

/** Cambia el almacenamiento del tope (p. ej. Redis) o reinicia el estado en pruebas. */
export function setGuardState(state: Partial<GuardState> | null): void {
  const g = globalThis as GlobalWithGuard;
  if (state === null) delete g[KEY];
  else g[KEY] = { ...guardState(), ...state };
}

/**
 * Corre `fn` respetando el tope de gasto y la concurrencia.
 * Lanza AppError 429 (tope) o 503 (ocupado) con Retry-After y un mensaje en español.
 * La corrida se cuenta cuando obtiene lugar, aunque luego falle: la IA pudo cobrar igual.
 */
export async function guardAgentRun<T>(fn: () => Promise<T>): Promise<T> {
  const { agent } = securityConfig();
  const { ledger, semaphore } = guardState();

  const release = await semaphore.acquire(agent.concurrency, agent.queue, agent.queueTimeoutMs);
  if (!release) throw new AppError(BUSY_MESSAGE, 503, { "Retry-After": "30" });

  try {
    const r = await ledger.reserve({ perHour: agent.maxPerHour, perDay: agent.maxPerDay });
    if (!r.ok) throw new AppError(BUDGET_MESSAGE[r.scope], 429, { "Retry-After": String(r.retryAfter) });
    return await fn();
  } finally {
    release();
  }
}
