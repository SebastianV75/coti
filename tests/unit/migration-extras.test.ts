import { readdirSync, readFileSync } from "fs";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterEach, expect, it } from "vitest";
import { setDb, type Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { balanceOf, receivedOf } from "@/lib/job-progress";
import { listSummaries } from "@/lib/quote-store";

const dir = path.join(process.cwd(), "drizzle");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const BUSINESS = "00000000-0000-0000-0000-000000000001";

afterEach(() => setDb(null));

it("0011: the quotes from before stay as they were, in every status, with the same balance", async () => {
  const pg = new PGlite();
  const run = (f: string) => pg.exec(readFileSync(path.join(dir, f), "utf8"));
  for (const f of files.filter((f) => f < "0011")) await run(f);
  await pg.exec(`
    insert into "user" (id, name, email) values ('u1', 'U', 'u1@ejemplo.mx');
    insert into businesses (id, user_id, name, phone, city, payment_terms, warranty, validity_days)
      values ('${BUSINESS}', 'u1', 'Obras', '33', 'Tepic', 'Mitad', '1 año', 15);
    insert into quotes (id, business_id, folio, status, created_at, follow_up_at, client, job, items, steps, subtotal, iva, total, deposit, deposit_rule, transcript, message, photos, origin)
      select s, '${BUSINESS}', s, s, now(), now(), '{}', '{}', '[]', '[]', 86.29, 13.81, 100.1, 33.37, '{"type":"amount","value":33.37}', '', '', 0, 'agent'
      from unnest(array['draft','sent','accepted','deposit_paid','finished','closed','lost']) s;`);
  const all = async () => (await pg.query("select * from quotes order by id")).rows;
  const before = await all();
  expect(before).toHaveLength(7);
  for (const f of files.filter((f) => f >= "0011")) await run(f);
  expect(await all()).toEqual(before);

  setDb(drizzle(pg, { schema }) as unknown as Db);
  const read = await listSummaries(BUSINESS);
  expect(read.map((q) => [q.extrasTotal, q.total, q.deposit, balanceOf(q)])).toEqual(Array(7).fill([0, 100.1, 33.37, 66.73]));
  expect(Object.fromEntries(read.map((q) => [q.status, receivedOf(q)]))).toEqual({
    draft: 0, sent: 0, accepted: 0, deposit_paid: 33.37, finished: 33.37, closed: 100.1, lost: 0,
  });
  await pg.close();
}, 30_000);
