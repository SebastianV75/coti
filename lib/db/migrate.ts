import path from "path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

export const MIGRATIONS_FOLDER = path.join(process.cwd(), "drizzle");

/** Any number, but fixed: it identifies the lock of Coti's migrations. */
const LOCK_ID = 7_264_841;

/**
 * Applies the pending migrations. The lock prevents two containers that start
 * at the same time (a rolling deploy) from applying the same one.
 */
export async function runMigrations(connectionString: string): Promise<void> {
  const client = new Client({ connectionString, connectionTimeoutMillis: 10_000 });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK_ID]);
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    // Closing the connection also releases the lock.
    await client.end();
  }
}
