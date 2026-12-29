import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type MockClient = {
  connect: ReturnType<typeof vi.fn>;
  query: ReturnType<typeof vi.fn>;
  end: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
};

const { clients, nextConnectOutcomes, migrateMock } = vi.hoisted(() => ({
  clients: [] as MockClient[],
  nextConnectOutcomes: [] as Array<Error | "ok">,
  migrateMock: vi.fn<() => Promise<void>>(),
}));

vi.mock("pg", () => {
  class Client {
    connect = vi.fn(async () => {
      const outcome = nextConnectOutcomes.shift() ?? "ok";
      if (outcome !== "ok") throw outcome;
    });
    query = vi.fn(async () => ({ rows: [] }));
    end = vi.fn(async () => undefined);
    on = vi.fn(() => this);
    constructor() {
      clients.push(this);
    }
  }
  return { Client };
});

vi.mock("drizzle-orm/node-postgres", () => ({
  drizzle: vi.fn((client: unknown) => ({ __client: client })),
}));

vi.mock("drizzle-orm/node-postgres/migrator", () => ({
  migrate: migrateMock,
}));

import { register } from "@/instrumentation";
import { MIGRATIONS_FOLDER, runMigrations } from "@/lib/db/migrate";

const TEST_PASS = "ClaveMuySecreta123";
const URL_WITH_SECRET = `postgres://coti:${TEST_PASS}@coti-db:5432/coti`; // not-a-secret

function codedError(message: string, code: string): Error & { code: string } {
  return Object.assign(new Error(message), { code });
}

beforeEach(() => {
  clients.length = 0;
  nextConnectOutcomes.length = 0;
  migrateMock.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("runMigrations startup retry", () => {
  it("retries transient unreachable errors, closes each failed client, locks and migrates once", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

    nextConnectOutcomes.push(
      codedError("getaddrinfo ENOTFOUND coti-db", "ENOTFOUND"),
      codedError("getaddrinfo EAI_AGAIN coti-db", "EAI_AGAIN"),
      codedError("connect ECONNREFUSED 172.18.0.2:5432", "ECONNREFUSED"),
      new Error("timeout expired"),
      new Error("Connection terminated unexpectedly"),
      codedError("the database system is starting up", "57P03"),
      new AggregateError([codedError("connect ECONNREFUSED ::1:5432", "ECONNREFUSED"), codedError("connect ECONNREFUSED 127.0.0.1:5432", "ECONNREFUSED")]),
      "ok"
    );

    const run = runMigrations(URL_WITH_SECRET);
    await vi.runAllTimersAsync();
    await run;

    expect(clients).toHaveLength(8);
    for (const client of clients) {
      expect(client.end).toHaveBeenCalledTimes(1);
    }

    const winner = clients[clients.length - 1];
    expect(winner.query).toHaveBeenCalledWith("select pg_advisory_lock($1)", [7_264_841]);
    expect(migrateMock).toHaveBeenCalledTimes(1);
    expect(migrateMock).toHaveBeenCalledWith(expect.anything(), { migrationsFolder: MIGRATIONS_FOLDER });

    // One log on first failure and one on recovery, never leaking credentials.
    expect(warn).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledTimes(1);
    const allLogs = [...warn.mock.calls, ...info.mock.calls].flat().join(" ");
    expect(allLogs).not.toContain("ClaveMuySecreta123");
    expect(allLogs).not.toContain(URL_WITH_SECRET);
  });

  it("uses a short, capped pause between retries", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "info").mockImplementation(() => undefined);

    for (let i = 0; i < 6; i++) {
      nextConnectOutcomes.push(codedError("connect ECONNREFUSED 127.0.0.1:5432", "ECONNREFUSED"));
    }
    nextConnectOutcomes.push("ok");

    const run = runMigrations(URL_WITH_SECRET);

    // Attempt 1 fails immediately; attempt 2 waits 500ms.
    await vi.advanceTimersByTimeAsync(499);
    expect(clients).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(clients).toHaveLength(2);

    // Backoff doubles: 1000ms, 2000ms, 4000ms, then caps at 5000ms.
    await vi.advanceTimersByTimeAsync(1000);
    expect(clients).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(2000);
    expect(clients).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(4000);
    expect(clients).toHaveLength(5);
    await vi.advanceTimersByTimeAsync(4999);
    expect(clients).toHaveLength(5);
    await vi.advanceTimersByTimeAsync(1);
    expect(clients).toHaveLength(6);
    await vi.advanceTimersByTimeAsync(5000);
    expect(clients).toHaveLength(7);

    await run;
  });

  it("does not retry a wrong password, missing database or migration error", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    nextConnectOutcomes.push(codedError('password authentication failed for user "coti"', "28P01"));
    await expect(runMigrations(URL_WITH_SECRET)).rejects.toThrow("password authentication failed");
    expect(clients).toHaveLength(1);
    expect(clients[0].end).toHaveBeenCalledTimes(1);

    nextConnectOutcomes.push(codedError('database "missing" does not exist', "3D000"));
    await expect(runMigrations(URL_WITH_SECRET)).rejects.toThrow('database "missing" does not exist');
    expect(clients).toHaveLength(2);
    expect(clients[1].end).toHaveBeenCalledTimes(1);

    nextConnectOutcomes.push("ok");
    migrateMock.mockRejectedValueOnce(new Error("syntax error in migration 0099"));
    await expect(runMigrations(URL_WITH_SECRET)).rejects.toThrow("syntax error in migration 0099");
    expect(clients).toHaveLength(3);
    expect(clients[2].end).toHaveBeenCalledTimes(1);

    nextConnectOutcomes.push(
      new AggregateError([
        codedError("connect ECONNREFUSED ::1:5432", "ECONNREFUSED"),
        codedError('password authentication failed for user "coti"', "28P01"),
      ])
    );
    await expect(runMigrations(URL_WITH_SECRET)).rejects.toBeInstanceOf(AggregateError);
    expect(clients).toHaveLength(4);
    expect(clients[3].end).toHaveBeenCalledTimes(1);

    expect(warn).not.toHaveBeenCalled();
  });

  it("starts cleanly without extra retry logs when the database is already up", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

    nextConnectOutcomes.push("ok");
    await runMigrations(URL_WITH_SECRET);

    expect(clients).toHaveLength(1);
    expect(clients[0].query).toHaveBeenCalledWith("select pg_advisory_lock($1)", [7_264_841]);
    expect(migrateMock).toHaveBeenCalledTimes(1);
    expect(clients[0].end).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });

  it("starts without touching Postgres in demo mode (without DATABASE_URL)", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("DATABASE_URL", "");
    await register();
    expect(clients).toHaveLength(0);
    expect(migrateMock).not.toHaveBeenCalled();
  });
});
