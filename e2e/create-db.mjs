// Deja vacía la base de la suite. Corre antes del servidor, que aplica las migraciones al arrancar.
import pg from "pg";

const url = new URL(process.env.DATABASE_URL);
const nombre = url.pathname.slice(1);
if (!/^[a-z0-9_]+_e2e$/.test(nombre)) {
  throw new Error(`La base de las pruebas E2E debe terminar en "_e2e" porque se borra; recibí "${nombre}".`);
}
url.pathname = "/postgres";
const client = new pg.Client({ connectionString: url.href });
try {
  await client.connect();
} catch (err) {
  throw new Error("No hay Postgres para las pruebas E2E. Levántalo con `docker compose up -d`.", { cause: err });
}
await client.query(`drop database if exists ${nombre} with (force)`);
await client.query(`create database ${nombre}`);
await client.end();
