import { readFileSync } from "fs";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterEach, describe, expect, it } from "vitest";
import { setDb, type Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { getQuote } from "@/lib/quote-store";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const BUSINESS = "00000000-0000-0000-0000-000000000001";
const OLD = ["0000_inicial", "0001_condiciones_y_anticipo", "0002_suscripciones_push", "0003_corridas_fecha"];

/** A database as production had it before 0004, with the Spanish names and stored values. */
async function oldDatabase() {
  const pg = new PGlite();
  for (const tag of OLD) await pg.exec(read(`drizzle/${tag}.sql`));
  await pg.exec(`
    create schema drizzle;
    create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint);
    insert into "user" (id, name, email) values ('u1', 'U', 'u1@ejemplo.mx');
    insert into negocios (id, user_id, nombre, telefono, ciudad, condiciones_pago, garantia, vigencia_dias, ultimo_folio)
      values ('00000000-0000-0000-0000-000000000001', 'u1', 'Obras', '33', 'Tepic', 'Mitad', '1 año', 15, 7);
    insert into conceptos (negocio_id, id, categoria, concepto, unidad, precio, costo)
      values ('00000000-0000-0000-0000-000000000001', 'a', 'Pintura', 'Vinílica', 'm²', 95, 58);
    insert into corridas (negocio_id) values ('00000000-0000-0000-0000-000000000001');
    insert into suscripciones_push (endpoint, negocio_id, p256dh, auth) values ('https://push/1', '00000000-0000-0000-0000-000000000001', 'k', 'a');
  `);
  const insert = `insert into cotizaciones (id, negocio_id, folio, status, created_at, follow_up_at, cliente, trabajo, items, steps, faltantes,
      subtotal, iva, total, anticipo, anticipo_regla, condiciones, transcripcion, mensaje, fotos, origen)
    values ($1, '00000000-0000-0000-0000-000000000001', $1, $2, '2026-12-01T00:00:00Z', '2026-12-04T00:00:00Z', $3, $4, $5, $6, $7, 100, 16, 116, 58, $8, $9, 'oí', 'hola', 1, $10)`;
  const client = { nombre: "Ana", telefono: "3311", direccion: "Calle 1" };
  const job = { oficio: "pintura", descripcion: "Sala", areaM2: 12, notas: "n", cuando: "ya" };
  const items = [
    { descripcion: "Vinílica", cantidad: 2, unidad: "m²", precioUnitario: 50, total: 100, calculo: "1 × 2", fuente: "nota", costoUnitario: 30 },
    // Older rows do not have the optional fields.
    { descripcion: "Resane", cantidad: 1, unidad: "servicio", precioUnitario: 0, total: 0, fuente: "estimado" },
  ];
  const steps = ["escuchar", "mirar", "entender", "precios", "calcular", "pdf", "mensaje"].map((id) => ({
    id, tool: "audio.transcribir", label: "L", detail: "D", ms: 1, status: "ok",
  }));
  const terms = { vigenciaDias: 15, condicionesPago: "Mitad", garantia: "1 año" };
  for (const [status, origin, rule, frozen] of [
    ["borrador", "agente", { tipo: "porcentaje", valor: 50 }, null],
    ["enviada", "manual", { tipo: "monto", valor: 58 }, terms],
    ["aceptada", "agente", { tipo: "porcentaje", valor: 50 }, terms],
    ["anticipo_pagado", "agente", { tipo: "porcentaje", valor: 50 }, terms],
    ["perdida", "agente", { tipo: "porcentaje", valor: 50 }, terms],
  ] as const) {
    const empty = status === "perdida";
    await pg.query(insert, [status, status, client, job, empty ? [] : items, empty ? [] : steps, empty ? null : ["x"], rule, frozen, origin]
      .map((v) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v)));
  }
  return pg;
}

async function dump(pg: PGlite, tables: string[]) {
  const out: Record<string, unknown[]> = {};
  for (const t of tables) out[t] = (await pg.query(`select * from ${t} order by 1, 2`)).rows;
  return out;
}

const catalog = async (pg: PGlite) =>
  (
    await pg.query(`
      select 'index' as kind, indexname as name, indexdef as def from pg_indexes where schemaname = 'public'
      union all select 'constraint', conname, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace and contype <> 'n'
      union all select 'sequence', sequencename, '' from pg_sequences where schemaname = 'public'
      union all select 'column', table_name || '.' || column_name, coalesce(column_default, '') from information_schema.columns where table_schema = 'public'
      order by 1, 2`)
  ).rows;

describe("migration 0004: English names", () => {
  afterEach(() => setDb(null));

  it("keeps the data readable by the app, and the revert script restores the old database", async () => {
    const pg = await oldDatabase();
    const oldTables = ["negocios", "conceptos", "cotizaciones", "corridas", "suscripciones_push"];
    const before = [await dump(pg, oldTables), await catalog(pg)];

    await pg.exec(read("drizzle/0004_english_names.sql"));
    // The app of today also reads the columns added later; they are not part of what the script reverts.
    await pg.exec(read("drizzle/0006_quote_views.sql"));
    await pg.exec(read("drizzle/0007_owner_emails.sql"));
    await pg.exec(read("drizzle/0008_negotiated_price.sql"));
    await pg.exec(read("drizzle/0009_after_deposit.sql"));
    await pg.exec(read("drizzle/0011_quote_extras.sql"));
    const db = drizzle(pg, { schema });
    setDb(db as unknown as Db);

    const sent = await getQuote(BUSINESS, "enviada");
    expect(sent).toMatchObject({
      status: "sent",
      origin: "manual",
      client: { name: "Ana", phone: "3311", address: "Calle 1" },
      job: { trade: "pintura", description: "Sala", areaM2: 12, notes: "n", timing: "ya" },
      items: [
        { description: "Vinílica", quantity: 2, unit: "m²", unitPrice: 50, total: 100, calculation: "1 × 2", source: "note", unitCost: 30 },
        { description: "Resane", quantity: 1, unit: "servicio", unitPrice: 0, total: 0, source: "estimate" },
      ],
      depositRule: { type: "amount", value: 58 },
      terms: { validityDays: 15, paymentTerms: "Mitad", warranty: "1 año" },
      missing: ["x"],
      transcript: "oí",
      message: "hola",
    });
    expect(sent!.steps.map((s) => s.id)).toEqual(["listen", "look", "understand", "prices", "calculate", "pdf", "message"]);
    expect(await db.select({ s: schema.quotes.status, o: schema.quotes.origin }).from(schema.quotes).orderBy(schema.quotes.id)).toEqual([
      { s: "accepted", o: "agent" },
      { s: "deposit_paid", o: "agent" },
      { s: "draft", o: "agent" },
      { s: "sent", o: "manual" },
      { s: "lost", o: "agent" },
    ]);
    const lost = await getQuote(BUSINESS, "perdida");
    expect([lost!.items, lost!.steps, lost!.missing]).toEqual([[], [], undefined]);
    expect((await getQuote(BUSINESS, "borrador"))!.terms).toBeUndefined();
    expect((await db.select().from(schema.businesses))[0]).toMatchObject({ name: "Obras", validityDays: 15, lastFolio: 7 });
    expect((await db.select().from(schema.concepts))[0]).toMatchObject({ concept: "Vinílica", price: 95, cost: 58, position: 1 });
    expect([await db.$count(schema.runs), await db.$count(schema.pushSubscriptions)]).toEqual([1, 1]);

    await pg.exec("drop table quote_extras");
    await pg.exec("alter table quotes drop column first_viewed_at, drop column last_viewed_at, drop column view_count, drop column deposit_reported_at, drop column discount, drop column discount_rule, drop column starts_on, drop column finished_at, drop column closed_at, drop column history");
    await pg.exec("alter table businesses drop column email_notices");
    await pg.exec(read("scripts/db/revert-0004.sql"));
    expect([await dump(pg, oldTables), await catalog(pg)]).toEqual(before);
    await pg.close();
  }, 30_000);

  it("leaves the same structure as a new database built from the schema", async () => {
    const pg = await oldDatabase();
    await pg.exec(read("drizzle/0004_english_names.sql"));
    const names = (await catalog(pg)).map((r) => (r as { name: string }).name).join(" ");
    expect(names).not.toMatch(/negocio|concepto|cotizacion|corrida|suscripcion|anticipo/);
    await pg.close();
  }, 30_000);
});
