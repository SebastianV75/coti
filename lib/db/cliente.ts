import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as esquema from "./esquema";

export type Db = NodePgDatabase<typeof esquema>;
/** La base o una transacción abierta: las consultas aceptan cualquiera de las dos. */
export type Executor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

// En globalThis: la recarga en desarrollo y las copias del módulo comparten un solo pool.
const KEY = Symbol.for("coti.db");
type GlobalWithDb = typeof globalThis & { [KEY]?: Db };

/** Base de datos de la app. Se conecta en la primera consulta, no al importar (el build no tiene base). */
export function getDb(): Db {
  const g = globalThis as GlobalWithDb;
  if (!g[KEY]) {
    const connectionString = process.env.DATABASE_URL?.trim();
    if (!connectionString) {
      throw new Error("Falta DATABASE_URL. En tu equipo: `docker compose up -d` y copia el valor de .env.example.");
    }
    const pool = new Pool({ connectionString, max: 10, connectionTimeoutMillis: 5_000 });
    // Sin esto, una conexión inactiva que se cae (reinicio de Postgres) tumba el proceso.
    pool.on("error", (err) => console.error("[coti] conexión con Postgres perdida:", err.message));
    g[KEY] = drizzle(pool, { schema: esquema });
  }
  return g[KEY];
}

/** Cambia la base (pruebas con PGlite); `null` la vuelve a crear desde DATABASE_URL. */
export function setDb(db: Db | null): void {
  const g = globalThis as GlobalWithDb;
  if (db) g[KEY] = db;
  else delete g[KEY];
}
