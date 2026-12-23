import { sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CODE_QUOTAS, canSendAnotherCode } from "@/lib/access";
import { getDb, setDb, type Db } from "@/lib/db/client";
import { rateLimits } from "@/lib/db/schema";
import { FallbackRateStore, PostgresRateStore, purgeExpiredLimits } from "@/lib/security/postgres-rate-store";
import { MemoryRateStore, type RateStore } from "@/lib/security/rate-limit";
import { middleware } from "@/middleware";
import { setupDb } from "./helpers";

setupDb();
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const W = 60_000;
const T0 = 1_000_000 * W;

describe("PostgresRateStore", () => {
  it("answers exactly like the memory store through several windows", async () => {
    const pg = new PostgresRateStore();
    const memory = new MemoryRateStore();
    let rejected = 0;
    // Steps of different sizes: bursts, window changes and gaps of more than two windows.
    for (let i = 0, now = T0; i < 300; i++, now += [10, 900, 7_000, 25_000][i % 4] + (i % 60 === 59 ? 3 * W : 0)) {
      const [a, b] = [await pg.hit("k", 5, W, now), await memory.hit("k", 5, W, now)];
      expect(a, `hit ${i}`).toEqual(b);
      if (!a.ok) rejected++;
    }
    expect(rejected).toBeGreaterThan(20);
    expect(rejected).toBeLessThan(280);
  });

  it("a new process goes on with the same count, and each key has its own", async () => {
    for (let i = 0; i < 3; i++) expect((await new PostgresRateStore().hit("a", 3, W, T0)).ok).toBe(true);
    expect(await new PostgresRateStore().hit("a", 3, W, T0 + 1_000)).toEqual({ ok: false, limit: 3, remaining: 0, retryAfter: 59 });
    expect((await new PostgresRateStore().hit("b", 3, W, T0)).ok).toBe(true);
  });

  it("limit 0 blocks everything", async () => {
    expect((await new PostgresRateStore().hit("a", 0, W, T0)).ok).toBe(false);
  });

  it("a request that arrives late does not erase what the next window already counted", async () => {
    const store = new PostgresRateStore();
    await store.hit("a", 3, W, T0 + W);
    await store.hit("a", 3, W, T0 + W);
    await store.hit("a", 3, W, T0 + W - 5);
    expect((await store.hit("a", 3, W, T0 + W + 5)).ok).toBe(false);
  });

  it("deletes only what no longer weighs in its own window", async () => {
    const store = new PostgresRateStore();
    await store.hit("minute", 1, W, T0);
    await store.hit("ten-minutes", 1, 10 * W, T0);
    await purgeExpiredLimits(T0 + 3 * W);
    expect(await getDb().$count(rateLimits)).toBe(1);
    expect((await store.hit("ten-minutes", 1, 10 * W, T0 + 3 * W)).ok).toBe(false);
  });

  it("neither what fits nor what is rejected waits for the disk", async () => {
    const db = getDb();
    for (const ok of [true, false]) {
      await db.transaction(async (tx) => {
        setDb(tx as unknown as Db);
        try {
          expect((await new PostgresRateStore().hit("a", 1, W, T0)).ok).toBe(ok);
          expect((await tx.execute(sql`show synchronous_commit`)).rows).toEqual([{ synchronous_commit: "off" }]);
        } finally {
          setDb(db);
        }
      });
    }
  });

  it("does not store the email or the IP", async () => {
    await canSendAnotherCode("victima@ejemplo.mx", "203.0.113.7");
    const { rows } = await getDb().execute(sql`select * from rate_limits`);
    expect(rows).toHaveLength(3);
    expect(JSON.stringify(rows)).not.toMatch(/victima|203\.0/);
  });
});

describe("the limits of the app are counted in the database", () => {
  const visit = () =>
    middleware(new NextRequest("http://localhost:3000/api/quotes", { method: "POST", headers: { "x-forwarded-for": "203.0.113.50" } }));

  it("the middleware and the access codes still reject after a restart", async () => {
    vi.stubEnv("COTI_TRUST_PROXY", "true");
    vi.stubEnv("COTI_RATE_CREATE", "2/600");
    // Away from the edge of a window.
    vi.useFakeTimers({ toFake: ["Date"], now: T0 + W });
    for (let i = 0; i < 2; i++) expect((await visit()).status).toBe(200);
    for (let i = 0; i < CODE_QUOTAS.byEmailAndIp; i++) expect((await canSendAnotherCode("a@ejemplo.mx", "1.1.1.1")).ok).toBe(true);

    // What a restart does: the modules, with whatever they keep in memory, are loaded again.
    const db = getDb();
    vi.resetModules();
    const fresh = await import("@/middleware");
    const access = await import("@/lib/access");
    expect(fresh.middleware).not.toBe(middleware);
    expect(getDb()).toBe(db);
    const again = await fresh.middleware(new NextRequest("http://localhost:3000/api/quotes", { method: "POST", headers: { "x-forwarded-for": "203.0.113.50" } }));
    expect(again.status).toBe(429);
    expect((await access.canSendAnotherCode("a@ejemplo.mx", "1.1.1.1")).ok).toBe(false);
  });
});

describe("when the database cannot count", () => {
  it("the limit still applies, counted in memory, and the log has no personal data", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const db = getDb();
    await db.execute(sql`alter table rate_limits rename to rate_limits_gone`);
    try {
      const store = new FallbackRateStore(new PostgresRateStore());
      expect((await store.hit("ana@ejemplo.mx", 2, W, T0)).ok).toBe(true);
      expect((await store.hit("ana@ejemplo.mx", 2, W, T0)).ok).toBe(true);
      expect((await store.hit("ana@ejemplo.mx", 2, W, T0)).ok).toBe(false);
    } finally {
      await db.execute(sql`alter table rate_limits_gone rename to rate_limits`);
    }
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.join(" ")).not.toContain("ana@");
  });

  it("without a database the page still opens", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("DATABASE_URL", "");
    const db = getDb();
    setDb(null);
    try {
      vi.resetModules();
      const fresh = await import("@/middleware");
      expect((await fresh.middleware(new NextRequest("http://localhost:3000/"))).status).toBe(200);
    } finally {
      setDb(db);
    }
  });

  it("does not wait for one that hangs, leaves it alone for a while and then goes back to it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const db = new MemoryRateStore();
    let hangs = true;
    const main: RateStore = { hit: vi.fn((...args: Parameters<RateStore["hit"]>) => (hangs ? new Promise<never>(() => undefined) : db.hit(...args))) };
    const store = new FallbackRateStore(main, new MemoryRateStore(), 20, 60);
    expect((await store.hit("a", 1, W, T0)).ok).toBe(true);
    expect((await store.hit("a", 1, W, T0)).ok).toBe(false);
    expect(main.hit).toHaveBeenCalledTimes(1);
    hangs = false;
    await new Promise((r) => setTimeout(r, 80));
    expect((await store.hit("a", 1, W, T0)).ok).toBe(true);
    expect(main.hit).toHaveBeenCalledTimes(2);
  });
});
