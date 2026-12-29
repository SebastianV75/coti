import path from "path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

export const MIGRATIONS_FOLDER = path.join(process.cwd(), "drizzle");

/** Any number, but fixed: it identifies the lock of Coti's migrations. */
const LOCK_ID = 7_264_841;

const CONNECT_TIMEOUT_MS = 10_000;
const INITIAL_RETRY_DELAY_MS = 500;
const MAX_RETRY_DELAY_MS = 5_000;

/**
 * Error codes that mean Postgres is not reachable yet (DNS, TCP, or startup/recovery),
 * never a wrong password (28P01), missing database (3D000), or SQL migration error.
 */
const RETRYABLE_CODES = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EHOSTDOWN",
  "ENETDOWN",
  "ECONNRESET",
  "EPIPE",
  "08001",
  "08006",
  "57P01",
  "57P02",
  "57P03",
]);

/** pg's own timeout / mid-handshake disconnect errors carry no `.code`. */
const RETRYABLE_MESSAGES = new Set(["timeout expired", "Connection terminated unexpectedly"]);

function errorCode(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null || !("code" in err)) return undefined;
  const { code } = err as { code?: unknown };
  return typeof code === "string" && code.length > 0 ? code : undefined;
}

function innerErrors(err: unknown): unknown[] | undefined {
  if (typeof err !== "object" || err === null || !("errors" in err)) return undefined;
  const { errors } = err as { errors?: unknown };
  return Array.isArray(errors) ? errors : undefined;
}

export function isDatabaseUnavailableError(err: unknown): boolean {
  const nested = innerErrors(err);
  if (nested && nested.length > 0) return nested.every(isDatabaseUnavailableError);
  const code = errorCode(err);
  if (code && RETRYABLE_CODES.has(code)) return true;
  if (err instanceof Error && RETRYABLE_MESSAGES.has(err.message)) return true;
  return false;
}

/** Short reason for logs without ever printing the connection string or credentials. */
function describeConnectError(err: unknown): string {
  const nested = innerErrors(err);
  if (nested && nested.length > 0) {
    return errorCode(err) ?? describeConnectError(nested[0]);
  }
  const code = errorCode(err);
  if (code === "57P03") return "57P03: database not accepting connections yet";
  if (code) return code;
  if (err instanceof Error && RETRYABLE_MESSAGES.has(err.message)) return err.message;
  return "unavailable";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function connectWithRetry(connectionString: string): Promise<Client> {
  const startedAt = Date.now();
  let attempts = 0;
  let delayMs = INITIAL_RETRY_DELAY_MS;

  while (true) {
    attempts += 1;
    const client = new Client({ connectionString, connectionTimeoutMillis: CONNECT_TIMEOUT_MS });
    // Prevent unhandled 'error' events if the socket dies while closing or after connect.
    client.on("error", () => undefined);
    try {
      await client.connect();
      if (attempts > 1) {
        const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
        console.info(`[coti] database connected after ${attempts} attempts (${elapsedSec}s); running migrations`);
      }
      return client;
    } catch (err) {
      await client.end().catch(() => undefined);
      if (!isDatabaseUnavailableError(err)) throw err;
      if (attempts === 1) {
        console.warn(`[coti] database not reachable yet (${describeConnectError(err)}); waiting to run migrations`);
      }
      await sleep(delayMs);
      delayMs = Math.min(delayMs * 2, MAX_RETRY_DELAY_MS);
    }
  }
}

/**
 * Applies the pending migrations. Waits while the database is not reachable yet
 * (for example after a server reboot), then takes the lock so two containers
 * starting together never apply the same migration twice.
 */
export async function runMigrations(connectionString: string): Promise<void> {
  const client = await connectWithRetry(connectionString);
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK_ID]);
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    // Closing the connection also releases the lock.
    await client.end().catch(() => undefined);
  }
}
