import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import {
  BUDGET_MESSAGE,
  BUSY_MESSAGE,
  Semaphore,
  guardAgentRun,
  reserveRun,
  semaphore,
} from "@/lib/security/agent-guard";
import * as quotesRoute from "@/app/api/quotes/route";
import { getDb } from "@/lib/db/cliente";
import { businesses } from "@/lib/db/esquema";
import { eq } from "drizzle-orm";
import { createAccount, account, request, setupDb } from "./helpers";

const HOUR = 3_600_000;

const T0 = Date.now();
const en = (ms: number) => new Date(T0 + ms);

describe("reservarCorrida (tope de gasto)", () => {
  setupDb();
  const WIDE = { perBusinessDay: 100, perHour: 100, perDay: 100 };

  it("corta por hora y libera cuando la corrida más vieja sale de la ventana", async () => {
    const { businessId } = account();
    const limits = { ...WIDE, perHour: 2 };
    expect((await reserveRun(businessId, limits, en(0))).ok).toBe(true);
    expect((await reserveRun(businessId, limits, en(1000))).ok).toBe(true);
    const r = await reserveRun(businessId, limits, en(2000));
    expect(r).toMatchObject({ ok: false, scope: "hour", retryAfter: Math.ceil((HOUR - 2000) / 1000) });
    expect((await reserveRun(businessId, limits, en(HOUR + 1))).ok).toBe(true);
  });

  it("corta por día aunque la hora tenga lugar", async () => {
    const { businessId } = account();
    const limits = { ...WIDE, perDay: 3 };
    for (let i = 0; i < 3; i++) await reserveRun(businessId, limits, en(i * 2 * HOUR));
    expect(await reserveRun(businessId, limits, en(7 * HOUR))).toMatchObject({ ok: false, scope: "day" });
    expect((await reserveRun(businessId, limits, en(24 * HOUR + 1))).ok).toBe(true);
  });

  it("un negocio que agota lo suyo no detiene a los demás", async () => {
    const other = await createAccount("vecino@ejemplo.mx", { prices: false });
    const limits = { ...WIDE, perBusinessDay: 1 };
    expect((await reserveRun(account().businessId, limits, en(0))).ok).toBe(true);
    expect(await reserveRun(account().businessId, limits, en(10))).toMatchObject({ ok: false, scope: "business" });
    expect((await reserveRun(other.businessId, limits, en(20))).ok).toBe(true);
  });

  it("un intento rechazado no cuenta como corrida", async () => {
    const { businessId } = account();
    const limits = { perBusinessDay: 1, perHour: 1, perDay: 1 };
    await reserveRun(businessId, limits, en(0));
    for (let i = 0; i < 5; i++) await reserveRun(businessId, limits, en(10));
    expect((await reserveRun(businessId, limits, en(24 * HOUR + 1))).ok).toBe(true);
  });

  const withHistory = (businessId: string) =>
    getDb().update(businesses).set({ createdAt: new Date(T0 - 30 * 24 * HOUR) }).where(eq(businesses.id, businessId));

  it("un negocio no se lleva todo el tope por hora de la app", async () => {
    const other = await createAccount("vecino2@ejemplo.mx", { prices: false });
    const limits = { ...WIDE, perHour: 10, perBusinessHour: 3 };
    for (let i = 0; i < 3; i++) expect((await reserveRun(account().businessId, limits, en(i))).ok).toBe(true);
    expect(await reserveRun(account().businessId, limits, en(10))).toMatchObject({ ok: false, scope: "businessHour" });
    expect((await reserveRun(other.businessId, limits, en(20))).ok).toBe(true);
    expect((await reserveRun(account().businessId, limits, en(HOUR + 10))).ok).toBe(true);
  });

  it("un negocio nuevo tiene un tope diario menor que uno con historial", async () => {
    const oldValue = await createAccount("viejo@ejemplo.mx", { prices: false });
    await withHistory(oldValue.businessId);
    const limits = { ...WIDE, perBusinessDay: 5, perNewBusinessDay: 2 };
    for (let i = 0; i < 2; i++) expect((await reserveRun(account().businessId, limits, en(i))).ok).toBe(true);
    expect(await reserveRun(account().businessId, limits, en(10))).toMatchObject({ ok: false, scope: "business" });
    for (let i = 0; i < 5; i++) expect((await reserveRun(oldValue.businessId, limits, en(20 + i))).ok).toBe(true);
  });

  it("cuentas nuevas, juntas, no agotan el tope de la app para los negocios con historial", async () => {
    const newOnes = [account(), await createAccount("nueva1@ejemplo.mx", { prices: false }), await createAccount("nueva2@ejemplo.mx", { prices: false })];
    const oldValue = await createAccount("viejo2@ejemplo.mx", { prices: false });
    await withHistory(oldValue.businessId);
    const limits = { ...WIDE, perHour: 10, newBusinessShare: 0.5 };
    let passed = 0;
    for (let i = 0; i < 12; i++) if ((await reserveRun(newOnes[i % 3].businessId, limits, en(i))).ok) passed++;
    expect(passed).toBe(5);
    expect(await reserveRun(newOnes[0].businessId, limits, en(50))).toMatchObject({ ok: false, scope: "hour" });
    for (let i = 0; i < 5; i++) expect((await reserveRun(oldValue.businessId, limits, en(60 + i))).ok).toBe(true);
  });

  it("varias a la vez no pasan juntas el último lugar", async () => {
    const limits = { ...WIDE, perHour: 3 };
    const r = await Promise.all(Array.from({ length: 8 }, () => reserveRun(account().businessId, limits)));
    expect(r.filter((x) => x.ok)).toHaveLength(3);
  });
});

describe("Semaphore (concurrencia)", () => {
  it("deja correr `max` a la vez y el siguiente entra al liberar", async () => {
    const s = new Semaphore();
    const a = await s.acquire(2, 5, 1000);
    const b = await s.acquire(2, 5, 1000);
    expect(s.running).toBe(2);
    const pending = s.acquire(2, 5, 1000);
    expect(s.queued).toBe(1);
    a!();
    const c = await pending;
    expect(c).toBeTypeOf("function");
    expect(s.running).toBe(2);
    b!();
    c!();
    expect(s.running).toBe(0);
  });

  it("cola llena → null al instante; espera agotada → null", async () => {
    vi.useFakeTimers();
    try {
      const s = new Semaphore();
      await s.acquire(1, 1, 500);
      const waiting = s.acquire(1, 1, 500);
      expect(await s.acquire(1, 1, 500)).toBeNull();
      vi.advanceTimersByTime(501);
      expect(await waiting).toBeNull();
      expect(s.queued).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("tope por dueño: cuenta activas y en cola, y se libera al terminar o al vencer la espera", async () => {
    vi.useFakeTimers();
    try {
      const s = new Semaphore();
      const a1 = await s.acquire(1, 5, 1000, "a", 2);
      const a2 = s.acquire(1, 5, 1000, "a", 2);
      expect(await s.acquire(1, 5, 1000, "a", 2)).toBeNull();
      const b = s.acquire(1, 5, 1000, "b", 2);
      expect(s.queued).toBe(2);
      a1!();
      const a2r = await a2;
      expect(a2r).toBeTypeOf("function");
      // "a" tiene una activa: le cabe otra en cola.
      const a3 = s.acquire(1, 5, 1000, "a", 2);
      expect(s.queued).toBe(2);
      vi.advanceTimersByTime(1001);
      expect(await a3).toBeNull();
      expect(await b).toBeNull();
      a2r!();
      expect(s.running).toBe(0);
      expect(await s.acquire(1, 5, 1000, "a", 2)).toBeTypeOf("function");
    } finally {
      vi.useRealTimers();
    }
  });

  it("liberar dos veces no descuadra el contador", async () => {
    const s = new Semaphore();
    const r = await s.acquire(1, 0, 10);
    r!();
    r!();
    expect(s.running).toBe(0);
  });
});

describe("guardAgentRun", () => {
  setupDb();
  // Estas pruebas miden los topes de toda la app con un solo negocio nuevo.
  beforeEach(() => {
    vi.stubEnv("COTI_AGENT_NEW_BUSINESS_PCT", "100");
    vi.stubEnv("COTI_AGENT_PER_BUSINESS", "10");
  });
  afterEach(() => void vi.unstubAllEnvs());
  const run = <T,>(fn: () => Promise<T>) => guardAgentRun(account().businessId, fn);

  it("pasado el tope por hora responde 429 con mensaje amable y Retry-After", async () => {
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_HOUR", "2");
    const fn = vi.fn(async () => "ok");
    await run(fn);
    await run(fn);
    const err = await run(fn).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(429);
    expect(err.message).toBe(BUDGET_MESSAGE.hour);
    expect(Number(err.headers["Retry-After"])).toBeGreaterThan(0);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("no corre más de COTI_AGENT_CONCURRENCY a la vez; con la cola llena responde 503", async () => {
    vi.stubEnv("COTI_AGENT_CONCURRENCY", "2");
    vi.stubEnv("COTI_AGENT_QUEUE", "1");
    let running = 0;
    let peak = 0;
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const job = async () => {
      running++;
      peak = Math.max(peak, running);
      await gate;
      running--;
      return "ok";
    };
    const runs = [run(job), run(job), run(job)];
    const rejected = await run(job).catch((e) => e);
    expect(rejected.status).toBe(503);
    expect(rejected.message).toBe(BUSY_MESSAGE);
    await vi.waitFor(() => expect(running).toBe(2));
    open();
    await expect(Promise.all(runs)).resolves.toEqual(["ok", "ok", "ok"]);
    expect(peak).toBe(2);
    expect(semaphore().running).toBe(0);
  });

  it("un negocio no acapara los lugares ni la cola: el siguiente de otro negocio sí entra", async () => {
    vi.stubEnv("COTI_AGENT_PER_BUSINESS", "2");
    const other = await createAccount("otro-slot@ejemplo.mx", { prices: false });
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const job = async () => {
      await gate;
      return "ok";
    };
    const mineOnes = [run(job), run(job)];
    const third = await run(job).catch((e) => e);
    expect(third.status).toBe(503);
    const ofOther = guardAgentRun(other.businessId, job);
    await vi.waitFor(() => expect(semaphore().running + semaphore().queued).toBe(3));
    open();
    await expect(Promise.all([...mineOnes, ofOther])).resolves.toEqual(["ok", "ok", "ok"]);
    expect(semaphore().running).toBe(0);
  });

  it("libera el lugar aunque la corrida falle", async () => {
    vi.stubEnv("COTI_AGENT_CONCURRENCY", "1");
    await expect(run(async () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    expect(semaphore().running).toBe(0);
  });
});

describe("POST /api/quotes con el tope agotado", () => {
  setupDb();
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("responde 429 { error } en español y con Retry-After, sin romper el formato", async () => {
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_HOUR", "0");
    const form = new FormData();
    form.set("note", "Pintar recámara de 20 m2");
    const res = await quotesRoute.POST(
      request("/api/quotes", { method: "POST", body: form })
    );
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
    expect(await res.json()).toEqual({ error: BUDGET_MESSAGE.hour });
  });
});
