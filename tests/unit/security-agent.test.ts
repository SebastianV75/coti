import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import {
  BUDGET_MESSAGE,
  BUSY_MESSAGE,
  Semaphore,
  guardAgentRun,
  purgeOldRuns,
  reserveRun,
  semaphore,
} from "@/lib/security/agent-guard";
import * as quotesRoute from "@/app/api/quotes/route";
import { getDb } from "@/lib/db/client";
import { businesses, runs } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { createAccount, account, request, setupDb } from "./helpers";

const HOUR = 3_600_000;

const T0 = Date.now();
const en = (ms: number) => new Date(T0 + ms);

describe("reserveRun (spending cap)", () => {
  setupDb();
  const WIDE = { perBusinessDay: 100, perHour: 100, perDay: 100 };

  it("cuts off per hour and frees up when the oldest run leaves the window", async () => {
    const { businessId } = account();
    const limits = { ...WIDE, perHour: 2 };
    expect((await reserveRun(businessId, limits, en(0))).ok).toBe(true);
    expect((await reserveRun(businessId, limits, en(1000))).ok).toBe(true);
    const r = await reserveRun(businessId, limits, en(2000));
    expect(r).toMatchObject({ ok: false, scope: "hour", retryAfter: Math.ceil((HOUR - 2000) / 1000) });
    expect((await reserveRun(businessId, limits, en(HOUR + 1))).ok).toBe(true);
  });

  it("cuts off per day even if the hour has room", async () => {
    const { businessId } = account();
    const limits = { ...WIDE, perDay: 3 };
    for (let i = 0; i < 3; i++) await reserveRun(businessId, limits, en(i * 2 * HOUR));
    expect(await reserveRun(businessId, limits, en(7 * HOUR))).toMatchObject({ ok: false, scope: "day" });
    expect((await reserveRun(businessId, limits, en(24 * HOUR + 1))).ok).toBe(true);
  });

  it("a business that uses up its own does not stop the others", async () => {
    const other = await createAccount("vecino@ejemplo.mx", { prices: false });
    const limits = { ...WIDE, perBusinessDay: 1 };
    expect((await reserveRun(account().businessId, limits, en(0))).ok).toBe(true);
    expect(await reserveRun(account().businessId, limits, en(10))).toMatchObject({ ok: false, scope: "business" });
    expect((await reserveRun(other.businessId, limits, en(20))).ok).toBe(true);
  });

  it("a rejected attempt does not count as a run", async () => {
    const { businessId } = account();
    const limits = { perBusinessDay: 1, perHour: 1, perDay: 1 };
    await reserveRun(businessId, limits, en(0));
    for (let i = 0; i < 5; i++) await reserveRun(businessId, limits, en(10));
    expect((await reserveRun(businessId, limits, en(24 * HOUR + 1))).ok).toBe(true);
  });

  const withHistory = (businessId: string) =>
    getDb().update(businesses).set({ createdAt: new Date(T0 - 30 * 24 * HOUR) }).where(eq(businesses.id, businessId));

  it("a business does not take all of the app's hourly cap", async () => {
    const other = await createAccount("vecino2@ejemplo.mx", { prices: false });
    const limits = { ...WIDE, perHour: 10, perBusinessHour: 3 };
    for (let i = 0; i < 3; i++) expect((await reserveRun(account().businessId, limits, en(i))).ok).toBe(true);
    expect(await reserveRun(account().businessId, limits, en(10))).toMatchObject({ ok: false, scope: "businessHour" });
    expect((await reserveRun(other.businessId, limits, en(20))).ok).toBe(true);
    expect((await reserveRun(account().businessId, limits, en(HOUR + 10))).ok).toBe(true);
  });

  it("a new business has a lower daily cap than one with history", async () => {
    const oldValue = await createAccount("viejo@ejemplo.mx", { prices: false });
    await withHistory(oldValue.businessId);
    const limits = { ...WIDE, perBusinessDay: 5, perNewBusinessDay: 2 };
    for (let i = 0; i < 2; i++) expect((await reserveRun(account().businessId, limits, en(i))).ok).toBe(true);
    expect(await reserveRun(account().businessId, limits, en(10))).toMatchObject({ ok: false, scope: "business" });
    for (let i = 0; i < 5; i++) expect((await reserveRun(oldValue.businessId, limits, en(20 + i))).ok).toBe(true);
  });

  it("new accounts, together, do not use up the app's cap for businesses with history", async () => {
    const newAccounts = [account(), await createAccount("nueva1@ejemplo.mx", { prices: false }), await createAccount("nueva2@ejemplo.mx", { prices: false })];
    const oldValue = await createAccount("viejo2@ejemplo.mx", { prices: false });
    await withHistory(oldValue.businessId);
    const limits = { ...WIDE, perHour: 10, newBusinessShare: 0.5 };
    let passed = 0;
    for (let i = 0; i < 12; i++) if ((await reserveRun(newAccounts[i % 3].businessId, limits, en(i))).ok) passed++;
    expect(passed).toBe(5);
    expect(await reserveRun(newAccounts[0].businessId, limits, en(50))).toMatchObject({ ok: false, scope: "hour" });
    for (let i = 0; i < 5; i++) expect((await reserveRun(oldValue.businessId, limits, en(60 + i))).ok).toBe(true);
  });

  it("retryAfter points at the oldest run of the window that blocks, not of another one", async () => {
    const { businessId } = account();
    const limits = { ...WIDE, perBusinessDay: 2 };
    await reserveRun(businessId, limits, en(0));
    await reserveRun(businessId, limits, en(5 * HOUR));
    // The day window blocks: it frees up when the run at t=0 leaves, 24 h after it.
    expect(await reserveRun(businessId, limits, en(6 * HOUR))).toMatchObject({
      ok: false,
      scope: "business",
      retryAfter: 18 * 3600,
    });
    // The hourly window of the app is not blocking and the oldest run in the last hour is the second one.
    const hourly = { ...WIDE, perHour: 1 };
    expect(await reserveRun(businessId, hourly, en(5 * HOUR + 1000))).toMatchObject({
      ok: false,
      scope: "hour",
      retryAfter: 3599,
    });
  });

  it("cleans up runs older than two days and keeps the rest", async () => {
    const { businessId } = account();
    const db = getDb();
    await db.insert(runs).values([
      { businessId, createdAt: en(-3 * 24 * HOUR) },
      { businessId, createdAt: en(-1 * 24 * HOUR) },
    ]);
    await purgeOldRuns(en(0));
    expect((await db.select().from(runs)).map((r) => r.createdAt.getTime())).toEqual([T0 - 24 * HOUR]);
  });

  it("several at once do not pass together into the last spot", async () => {
    const limits = { ...WIDE, perHour: 3 };
    const r = await Promise.all(Array.from({ length: 8 }, () => reserveRun(account().businessId, limits)));
    expect(r.filter((x) => x.ok)).toHaveLength(3);
  });
});

describe("Semaphore (concurrency)", () => {
  it("lets `max` run at once and the next one enters on release", async () => {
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

  it("full queue → null at once; wait exhausted → null", async () => {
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

  it("cap per owner: counts active and queued, and is released on finishing or when the wait expires", async () => {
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
      // "a" has one active: one more fits in the queue.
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

  it("releasing twice does not unbalance the counter", async () => {
    const s = new Semaphore();
    const r = await s.acquire(1, 0, 10);
    r!();
    r!();
    expect(s.running).toBe(0);
  });
});

describe("guardAgentRun", () => {
  setupDb();
  // These tests measure the app-wide caps with a single new business.
  beforeEach(() => {
    vi.stubEnv("COTI_AGENT_NEW_BUSINESS_PCT", "100");
    vi.stubEnv("COTI_AGENT_PER_BUSINESS", "10");
  });
  afterEach(() => void vi.unstubAllEnvs());
  const run = <T,>(fn: () => Promise<T>) => guardAgentRun(account().businessId, fn);

  it("past the hourly cap it answers 429 with a friendly message and Retry-After", async () => {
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

  it("does not run more than COTI_AGENT_CONCURRENCY at once; with a full queue it answers 503", async () => {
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

  it("a business does not hog the spots or the queue: the next one from another business does get in", async () => {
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

  it("frees the spot even if the run fails", async () => {
    vi.stubEnv("COTI_AGENT_CONCURRENCY", "1");
    await expect(run(async () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    expect(semaphore().running).toBe(0);
  });
});

describe("POST /api/quotes with the cap used up", () => {
  setupDb();
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("answers 429 { error } in Spanish and with Retry-After, without breaking the format", async () => {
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
