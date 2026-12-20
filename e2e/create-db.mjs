// Leaves the suite's database empty. Runs before the server, which applies the migrations at startup.
import pg from "pg";

const url = new URL(process.env.DATABASE_URL);
const name = url.pathname.slice(1);
if (!/^[a-z0-9_]+_e2e$/.test(name)) {
  throw new Error(`The E2E database name must end in "_e2e" because it is dropped; got "${name}".`);
}
url.pathname = "/postgres";
const client = new pg.Client({ connectionString: url.href });
try {
  await client.connect();
} catch (err) {
  throw new Error("There is no Postgres for the E2E tests. Start it with `docker compose up -d`.", { cause: err });
}
await client.query(`drop database if exists ${name} with (force)`);
await client.query(`create database ${name}`);
await client.end();
