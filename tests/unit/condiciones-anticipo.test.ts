import { readFileSync } from "fs";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import { anticipoDeCosto, contradiceAnticipo, etiquetaAnticipo } from "@/lib/anticipo";
import { CONDICIONES_INICIALES } from "@/lib/business";
import { saveBusiness } from "@/lib/business-store";
import { aceptarPorCliente, cambiarAnticipo, editarCotizacion, transitionQuote, versionCliente } from "@/lib/quote-store";
import { canTransition } from "@/lib/schemas";
import { NEGOCIO, crearCuenta, ctxId, cuenta, guardar, leer, makeQuote, pedir, setupDb } from "./helpers";

setupDb();

const yo = () => cuenta().negocioId;
const pasar = (id: string, a: Parameters<typeof transitionQuote>[2]) => transitionQuote(yo(), id, a, canTransition);
const nuevas = { vigenciaDias: 3, condicionesPago: "Todo por adelantado.", garantia: "Sin garantía." };
const cambiarNegocio = () => saveBusiness(cuenta().userId, { ...NEGOCIO, ...nuevas });
const originales = { vigenciaDias: NEGOCIO.vigenciaDias, condicionesPago: NEGOCIO.condicionesPago, garantia: NEGOCIO.garantia };
const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();

describe("condiciones congeladas", () => {
  it("al mandarla se queda con las del momento, aunque después cambie Mi negocio", async () => {
    await guardar(makeQuote({ id: "a" }));
    expect((await leer("a"))?.condiciones).toBeUndefined();
    await pasar("a", "enviada");
    await cambiarNegocio();
    await pasar("a", "aceptada");
    await pasar("a", "anticipo_pagado");
    expect((await leer("a"))?.condiciones).toEqual(originales);
  });

  it("un borrador usa las vigentes: las toma hasta que se manda", async () => {
    await guardar(makeQuote({ id: "b" }));
    await cambiarNegocio();
    await pasar("b", "enviada");
    expect((await leer("b"))?.condiciones).toEqual(nuevas);
  });

  it("volver a borrador suelta la copia", async () => {
    await guardar(makeQuote({ id: "c" }));
    await pasar("c", "perdida");
    await pasar("c", "borrador");
    expect((await leer("c"))?.condiciones).toBeUndefined();
  });

  it("acortar la vigencia no vence lo que ya se mandó; un borrador sí sigue la nueva", async () => {
    await guardar(makeQuote({ id: "mandada", createdAt: hace(8) }));
    await guardar(makeQuote({ id: "sin-mandar", folio: "COT-2026-0901", createdAt: hace(8) }));
    await pasar("mandada", "enviada");
    await cambiarNegocio();
    const mandada = (await leer("mandada"))!;
    expect((await aceptarPorCliente("mandada", versionCliente(mandada))).ok).toBe(true);
    const sinMandar = (await leer("sin-mandar"))!;
    expect((await aceptarPorCliente("sin-mandar", versionCliente(sinMandar))).ok).toBe(false);
  });
});

const patch = (id: string, body: unknown, cookie?: string) =>
  quoteRoute.PATCH(
    pedir(`/api/quotes/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body), ...(cookie ? { cookie } : {}) }),
    ctxId(id)
  );

describe("cambiar el anticipo", () => {
  it("por porcentaje o por monto, en borrador y enviada", async () => {
    await guardar(makeQuote({ id: "a" }));
    const res = await patch("a", { anticipo: { tipo: "porcentaje", valor: 30 } });
    expect(res.status).toBe(200);
    expect((await res.json()).quote).toMatchObject({ total: 4408, anticipo: 1322.4 });
    await pasar("a", "enviada");
    expect((await patch("a", { anticipo: { tipo: "monto", valor: 2000 } })).status).toBe(200);
    expect(await leer("a")).toMatchObject({ anticipo: 2000, anticipoRegla: { tipo: "monto", valor: 2000 }, status: "enviada" });
  });

  it("al corregir partidas, el porcentaje se recalcula y el monto se queda", async () => {
    await guardar(makeQuote({ id: "a" }));
    await cambiarAnticipo(yo(), "a", { tipo: "porcentaje", valor: 30 });
    await editarCotizacion(yo(), "a", { partidas: [{ partida: 0, cantidad: 20 }] }, []);
    expect(await leer("a")).toMatchObject({ total: 2204, anticipo: 661.2 });
    await cambiarAnticipo(yo(), "a", { tipo: "monto", valor: 1000 });
    await editarCotizacion(yo(), "a", { partidas: [{ partida: 0, cantidad: 40 }] }, []);
    expect(await leer("a")).toMatchObject({ total: 4408, anticipo: 1000 });
  });

  it("rechaza valores imposibles, más que el total y campos de más", async () => {
    await guardar(makeQuote({ id: "a" }));
    for (const anticipo of [
      { tipo: "porcentaje", valor: 0 },
      { tipo: "porcentaje", valor: 101 },
      { tipo: "porcentaje", valor: 33.3 },
      { tipo: "monto", valor: 0 },
      { tipo: "monto", valor: 4408.01 },
      { tipo: "otro", valor: 10 },
      { tipo: "monto" },
      null,
    ]) {
      expect((await patch("a", { anticipo })).status, JSON.stringify(anticipo)).toBe(400);
    }
    expect((await patch("a", { anticipo: { tipo: "porcentaje", valor: 30 }, total: 1 })).status).toBe(400);
    expect((await leer("a"))?.anticipo).toBe(2204);
  });

  it("aceptada ya tiene un monto acordado, y la de otro negocio no existe", async () => {
    await guardar(makeQuote({ id: "a", status: "aceptada" }));
    expect((await patch("a", { anticipo: { tipo: "porcentaje", valor: 30 } })).status).toBe(400);
    const { cookie } = await crearCuenta("vecino@ejemplo.mx", { precios: false });
    expect((await patch("a", { anticipo: { tipo: "porcentaje", valor: 30 } }, cookie)).status).toBe(404);
  });
});

describe("textos del anticipo", () => {
  it("el monto fijo no dice porcentaje y el costo se redondea a cientos sin pasar del total", () => {
    expect(etiquetaAnticipo({ anticipoRegla: { tipo: "porcentaje", valor: 30 } })).toBe("Anticipo del 30%");
    expect(etiquetaAnticipo({ anticipoRegla: { tipo: "monto", valor: 3000 } })).toBe("Anticipo");
    expect(anticipoDeCosto(2320, 4408)).toBe(2400);
    expect(anticipoDeCosto(4380, 4350)).toBe(4350);
  });

  it("detecta condiciones que piden otro porcentaje", () => {
    expect(contradiceAnticipo("Anticipo del 50%; el 50 % al terminar.", 30)).toBe(true);
    expect(contradiceAnticipo("Anticipo del 30%; el 70% al terminar.", 30)).toBe(false);
    expect(contradiceAnticipo("Anticipo del 50%.", null)).toBe(true);
    expect(contradiceAnticipo(CONDICIONES_INICIALES.condicionesPago, 30)).toBe(false);
  });
});

describe("migración con datos anteriores", () => {
  it("congela las que ya salieron de borrador y solo cambia el texto inicial que nadie editó", async () => {
    const pg = new PGlite();
    const correr = (archivo: string) => pg.exec(readFileSync(path.join(process.cwd(), "drizzle", archivo), "utf8"));
    await correr("0000_inicial.sql");
    const inicial = "Anticipo del 50% para programar y arrancar la obra; el 50% restante se liquida al terminar el trabajo.";
    for (const [u, texto] of [["u1", inicial], ["u2", "Mitad y mitad."]]) {
      await pg.query(`insert into "user" (id, name, email) values ($1, $1, $1)`, [u]);
      const { rows } = await pg.query<{ id: string }>(
        `insert into negocios (user_id, nombre, telefono, ciudad, condiciones_pago, garantia, vigencia_dias) values ($1, 'N', '1', 'C', $2, 'G', 15) returning id`,
        [u, texto]
      );
      for (const status of ["borrador", "enviada"]) {
        await pg.query(
          `insert into cotizaciones (id, negocio_id, folio, status, created_at, follow_up_at, cliente, trabajo, items, steps, subtotal, iva, total, anticipo, transcripcion, mensaje, fotos, origen)
           values ($1, $2, $1, $3, now(), now(), '{}', '{}', '[]', '[]', 100, 16, 116, 58, '', '', 0, 'agente')`,
          [`${u}-${status}`, rows[0].id, status]
        );
      }
    }
    await correr("0001_condiciones_y_anticipo.sql");

    const q = await pg.query(`select id, condiciones, anticipo_regla from cotizaciones order by id`);
    const regla = { tipo: "porcentaje", valor: 50 };
    expect(q.rows).toEqual([
      { id: "u1-borrador", condiciones: null, anticipo_regla: regla },
      { id: "u1-enviada", condiciones: { vigenciaDias: 15, condicionesPago: inicial, garantia: "G" }, anticipo_regla: regla },
      { id: "u2-borrador", condiciones: null, anticipo_regla: regla },
      { id: "u2-enviada", condiciones: { vigenciaDias: 15, condicionesPago: "Mitad y mitad.", garantia: "G" }, anticipo_regla: regla },
    ]);
    const n = await pg.query(`select condiciones_pago, anticipo_pct from negocios order by user_id`);
    expect(n.rows).toEqual([
      { condiciones_pago: CONDICIONES_INICIALES.condicionesPago, anticipo_pct: 50 },
      { condiciones_pago: "Mitad y mitad.", anticipo_pct: 50 },
    ]);
    await pg.close();
  }, 30_000);
});
