import path from "path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

export const CARPETA_MIGRACIONES = path.join(process.cwd(), "drizzle");

/** Número cualquiera, pero fijo: identifica el candado de las migraciones de Coti. */
const CANDADO = 7_264_841;

/**
 * Aplica las migraciones pendientes. El candado evita que dos contenedores que arrancan
 * a la vez (un deploy con relevo) apliquen la misma.
 */
export async function migrar(connectionString: string): Promise<void> {
  const client = new Client({ connectionString, connectionTimeoutMillis: 10_000 });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [CANDADO]);
    await migrate(drizzle(client), { migrationsFolder: CARPETA_MIGRACIONES });
  } finally {
    // Cerrar la conexión también suelta el candado.
    await client.end();
  }
}
