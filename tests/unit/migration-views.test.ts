import { readdirSync, readFileSync } from "fs";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

const dir = path.join(process.cwd(), "drizzle");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

it("0006: what was sent before, or by the previous version, stays as not known", async () => {
  const pg = new PGlite();
  const run = (f: string) => pg.exec(readFileSync(path.join(dir, f), "utf8"));
  for (const f of files.filter((f) => f < "0006")) await run(f);
  await pg.exec(`
    insert into "user" (id, name, email) values ('u1', 'U', 'u1@ejemplo.mx');
    insert into businesses (id, user_id, name, phone, city, payment_terms, warranty, validity_days)
      values ('00000000-0000-0000-0000-000000000001', 'u1', 'Obras', '33', 'Tepic', 'Mitad', '1 año', 15);`);
  const insert = (id: string, status: string) =>
    pg.query(
      `insert into quotes (id, business_id, folio, status, created_at, follow_up_at, client, job, items, steps, subtotal, iva, total, deposit, transcript, message, photos, origin)
       values ($1, '00000000-0000-0000-0000-000000000001', $1, $2, now(), now(), '{}', '{}', '[]', '[]', 0, 0, 0, 0, '', '', 0, 'agent')`,
      [id, status]
    );
  await insert("sent", "sent");
  await insert("draft", "draft");
  await run(files.find((f) => f.startsWith("0006"))!);
  await insert("by-previous-version", "sent");
  const { rows } = await pg.query("select id, view_count from quotes order by id");
  expect(rows).toEqual([
    { id: "by-previous-version", view_count: null },
    { id: "draft", view_count: null },
    { id: "sent", view_count: null },
  ]);
  await pg.close();
});
