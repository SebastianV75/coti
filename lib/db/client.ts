import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
/** The database or an open transaction: queries accept either. */
export type Executor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

// On globalThis: development reload and module copies share a single pool.
const KEY = Symbol.for("coti.db");
type GlobalWithDb = typeof globalThis & { [KEY]?: Db };

/** The app's database. It connects on the first query, not on import (the build has no database). */
export function getDb(): Db {
  const g = globalThis as GlobalWithDb;
  if (!g[KEY]) {
    const connectionString = process.env.DATABASE_URL?.trim();
    if (!connectionString) {
      throw new Error("DATABASE_URL is missing. On your machine: `docker compose up -d` and copy the value from .env.example.");
    }
    const pool = new Pool({ connectionString, max: 10, connectionTimeoutMillis: 5_000 });
    // Without this, an idle connection that drops (Postgres restart) takes down the process.
    pool.on("error", (err) => console.error("[coti] Postgres connection lost:", err.message));
    g[KEY] = drizzle(pool, { schema });
  }
  return g[KEY];
}

/** Swaps the database (tests with PGlite); `null` creates it again from DATABASE_URL. */
export function setDb(db: Db | null): void {
  const g = globalThis as GlobalWithDb;
  if (db) g[KEY] = db;
  else delete g[KEY];
}
