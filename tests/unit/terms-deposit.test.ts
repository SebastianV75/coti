import { readFileSync } from "fs";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import { depositFromCost, contradictsDeposit, depositLabel } from "@/lib/deposit";
import { INITIAL_TERMS } from "@/lib/business";
import { saveBusiness } from "@/lib/business-store";
import { acceptByClient, changeDeposit, editQuote, transitionQuote, clientVersion } from "@/lib/quote-store";
import { canTransition } from "@/lib/schemas";
import { BUSINESS, createAccount, ctxId, account, save, readStored, makeQuote, request, setupDb } from "./helpers";

setupDb();

const me = () => account().businessId;
const pass = (id: string, a: Parameters<typeof transitionQuote>[2]) => transitionQuote(me(), id, a, canTransition);
const newTerms = { validityDays: 3, paymentTerms: "Todo por adelantado.", warranty: "Sin garantía." };
const changeBusiness = () => saveBusiness(account().userId, { ...BUSINESS, ...newTerms });
const originals = { validityDays: BUSINESS.validityDays, paymentTerms: BUSINESS.paymentTerms, warranty: BUSINESS.warranty };
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

describe("frozen terms", () => {
  it("when sent it keeps the ones from that moment, even if Mi negocio changes later", async () => {
    await save(makeQuote({ id: "a" }));
    expect((await readStored("a"))?.terms).toBeUndefined();
    await pass("a", "sent");
    await changeBusiness();
    await pass("a", "accepted");
    await pass("a", "deposit_paid");
    expect((await readStored("a"))?.terms).toEqual(originals);
  });

  it("a draft uses the current ones: it takes them only when it is sent", async () => {
    await save(makeQuote({ id: "b" }));
    await changeBusiness();
    await pass("b", "sent");
    expect((await readStored("b"))?.terms).toEqual(newTerms);
  });

  it("going back to draft drops the copy", async () => {
    await save(makeQuote({ id: "c" }));
    await pass("c", "lost");
    await pass("c", "draft");
    expect((await readStored("c"))?.terms).toBeUndefined();
  });

  it("shortening the validity does not expire what was already sent; a draft does follow the new one", async () => {
    await save(makeQuote({ id: "mandada", createdAt: ago(8) }));
    await save(makeQuote({ id: "sin-mandar", folio: "COT-2026-0901", createdAt: ago(8) }));
    await pass("mandada", "sent");
    await changeBusiness();
    const hasSent = (await readStored("mandada"))!;
    expect((await acceptByClient("mandada", clientVersion(hasSent))).ok).toBe(true);
    const unsent = (await readStored("sin-mandar"))!;
    expect((await acceptByClient("sin-mandar", clientVersion(unsent))).ok).toBe(false);
  });
});

const patch = (id: string, body: unknown, cookie?: string) =>
  quoteRoute.PATCH(
    request(`/api/quotes/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body), ...(cookie ? { cookie } : {}) }),
    ctxId(id)
  );

describe("changing the deposit", () => {
  it("by percentage or by amount, in draft and sent", async () => {
    await save(makeQuote({ id: "a" }));
    const res = await patch("a", { deposit: { type: "percent", value: 30 } });
    expect(res.status).toBe(200);
    expect((await res.json()).quote).toMatchObject({ total: 4408, deposit: 1322.4 });
    await pass("a", "sent");
    expect((await patch("a", { deposit: { type: "amount", value: 2000 } })).status).toBe(200);
    expect(await readStored("a")).toMatchObject({ deposit: 2000, depositRule: { type: "amount", value: 2000 }, status: "sent" });
  });

  it("when correcting line items, the percentage is recalculated and the amount stays", async () => {
    await save(makeQuote({ id: "a" }));
    await changeDeposit(me(), "a", { type: "percent", value: 30 });
    await editQuote(me(), "a", { lineItems: [{ lineItem: 0, quantity: 20 }] }, []);
    expect(await readStored("a")).toMatchObject({ total: 2204, deposit: 661.2 });
    await changeDeposit(me(), "a", { type: "amount", value: 1000 });
    await editQuote(me(), "a", { lineItems: [{ lineItem: 0, quantity: 40 }] }, []);
    expect(await readStored("a")).toMatchObject({ total: 4408, deposit: 1000 });
  });

  it("rejects impossible values, more than the total and extra fields", async () => {
    await save(makeQuote({ id: "a" }));
    for (const deposit of [
      { type: "percent", value: 0 },
      { type: "percent", value: 101 },
      { type: "percent", value: 33.3 },
      { type: "amount", value: 0 },
      { type: "amount", value: 4408.01 },
      { type: "otro", value: 10 },
      { type: "amount" },
      null,
    ]) {
      expect((await patch("a", { deposit })).status, JSON.stringify(deposit)).toBe(400);
    }
    expect((await patch("a", { deposit: { type: "percent", value: 30 }, total: 1 })).status).toBe(400);
    expect((await readStored("a"))?.deposit).toBe(2204);
  });

  it("accepted already has an agreed amount, and another business's does not exist", async () => {
    await save(makeQuote({ id: "a", status: "accepted" }));
    expect((await patch("a", { deposit: { type: "percent", value: 30 } })).status).toBe(400);
    const { cookie } = await createAccount("vecino@ejemplo.mx", { prices: false });
    expect((await patch("a", { deposit: { type: "percent", value: 30 } }, cookie)).status).toBe(404);
  });
});

describe("deposit texts", () => {
  it("the fixed amount does not state a percentage and the cost is rounded to hundreds without exceeding the total", () => {
    expect(depositLabel({ extrasTotal: 0, depositRule: { type: "percent", value: 30 } })).toBe("Anticipo del 30%");
    expect(depositLabel({ extrasTotal: 0, depositRule: { type: "amount", value: 3000 } })).toBe("Anticipo");
    expect(depositFromCost(2320, 4408)).toBe(2400);
    expect(depositFromCost(4380, 4350)).toBe(4350);
  });

  it("detects terms that ask for another percentage", () => {
    expect(contradictsDeposit("Anticipo del 50%; el 50 % al terminar.", 30)).toBe(true);
    expect(contradictsDeposit("Anticipo del 30%; el 70% al terminar.", 30)).toBe(false);
    expect(contradictsDeposit("Anticipo del 50%.", null)).toBe(true);
    expect(contradictsDeposit(INITIAL_TERMS.paymentTerms, 30)).toBe(false);
  });
});

describe("migration with previous data", () => {
  it("freezes the ones that already left draft and only changes the initial text nobody edited", async () => {
    const pg = new PGlite();
    const run = (file: string) => pg.exec(readFileSync(path.join(process.cwd(), "drizzle", file), "utf8"));
    await run("0000_inicial.sql");
    const initial = "Anticipo del 50% para programar y arrancar la obra; el 50% restante se liquida al terminar el trabajo.";
    for (const [u, text] of [["u1", initial], ["u2", "Mitad y mitad."]]) {
      await pg.query(`insert into "user" (id, name, email) values ($1, $1, $1)`, [u]);
      const { rows } = await pg.query<{ id: string }>(
        `insert into negocios (user_id, nombre, telefono, ciudad, condiciones_pago, garantia, vigencia_dias) values ($1, 'N', '1', 'C', $2, 'G', 15) returning id`,
        [u, text]
      );
      for (const status of ["borrador", "enviada"]) {
        await pg.query(
          `insert into cotizaciones (id, negocio_id, folio, status, created_at, follow_up_at, cliente, trabajo, items, steps, subtotal, iva, total, anticipo, transcripcion, mensaje, fotos, origen)
           values ($1, $2, $1, $3, now(), now(), '{}', '{}', '[]', '[]', 100, 16, 116, 58, '', '', 0, 'agente')`,
          [`${u}-${status}`, rows[0].id, status]
        );
      }
    }
    await run("0001_condiciones_y_anticipo.sql");

    const q = await pg.query(`select id, condiciones, anticipo_regla from cotizaciones order by id`);
    const rule = { tipo: "porcentaje", valor: 50 };
    expect(q.rows).toEqual([
      { id: "u1-borrador", condiciones: null, anticipo_regla: rule },
      { id: "u1-enviada", condiciones: { vigenciaDias: 15, condicionesPago: initial, garantia: "G" }, anticipo_regla: rule },
      { id: "u2-borrador", condiciones: null, anticipo_regla: rule },
      { id: "u2-enviada", condiciones: { vigenciaDias: 15, condicionesPago: "Mitad y mitad.", garantia: "G" }, anticipo_regla: rule },
    ]);
    const n = await pg.query(`select condiciones_pago, anticipo_pct from negocios order by user_id`);
    expect(n.rows).toEqual([
      { condiciones_pago: INITIAL_TERMS.paymentTerms, anticipo_pct: 50 },
      { condiciones_pago: "Mitad y mitad.", anticipo_pct: 50 },
    ]);
    await pg.close();
  }, 30_000);
});
