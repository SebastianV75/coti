import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import { addConcept } from "@/lib/catalog-store";
import { CATALOG } from "@/lib/catalog";
import { getQuote, insertQuote } from "@/lib/db";
import { aplicarPartidas, preguntasDeCantidad, quitarFaltantesResueltos } from "@/lib/editar-partidas";
import { AppError } from "@/lib/errors";
import { calcularTotales } from "@/lib/pricing";
import { MAX_PARTIDAS, editarPartidasBodySchema } from "@/lib/schemas";
import type { LineItem } from "@/lib/types";
import { makeQuote, setupTempData } from "./helpers";

setupTempData();
const BASE = "http://localhost:3000";

function patch(id: string, body: unknown) {
  return quoteRoute.PATCH(
    new NextRequest(`${BASE}/api/quotes/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  );
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const items: LineItem[] = [
  { descripcion: "Limpieza y preparación de superficie", cantidad: 78, unidad: "m²", precioUnitario: 35, total: 2730, calculo: "6 × 13 = 78 m²", fuente: "nota", costoUnitario: 20 },
  { descripcion: "Impermeabilizante acrílico 5 años (3 capas)", cantidad: 78, unidad: "m²", precioUnitario: 210, total: 16380, costoUnitario: 120 },
];
const faltantes = [
  'Falta la cantidad de "Sellado de grietas y fisuras" (ml): medir en la visita.',
  'Confirmar en la visita: 78 m² de "Limpieza y preparación de superficie" (estimado).',
  "Confirmar si el cliente quiere acabado blanco.",
];
const base = () => makeQuote({ id: "ed-1", items, subtotal: 19110, iva: 3057.6, total: 22167.6, anticipo: 11083.8, faltantes });

const issue = (body: unknown) => {
  const r = editarPartidasBodySchema.safeParse(body);
  return r.success ? null : r.error.issues[0]?.message;
};

describe("editarPartidasBodySchema", () => {
  it("acepta partidas existentes y conceptos nuevos con su cantidad", () => {
    expect(issue({ partidas: [{ partida: 0, cantidad: 10 }, { conceptoId: "imp-grietas", cantidad: 12.5 }] })).toBeNull();
  });

  it("rechaza precios, totales o costos mandados por el cliente", () => {
    expect(issue({ partidas: [{ partida: 0, cantidad: 1, precioUnitario: 1 }] })).toMatch(/nunca precios/);
    expect(issue({ partidas: [{ conceptoId: "imp-grietas", cantidad: 1, total: 1 }] })).toMatch(/nunca precios/);
    expect(issue({ partidas: [{ conceptoId: "imp-grietas", cantidad: 1, costoUnitario: 0 }] })).toMatch(/nunca precios/);
    expect(issue({ partidas: [{ partida: 0, cantidad: 1 }], total: 1 })).toMatch(/Solo se mandan las partidas/);
  });

  it("rechaza cantidades inválidas", () => {
    for (const cantidad of [0, -3, 0.001, "5", null, undefined, Infinity]) {
      expect(issue({ partidas: [{ partida: 0, cantidad }] }), String(cantidad)).not.toBeNull();
    }
  });

  it("rechaza la lista vacía, demasiadas partidas y formas ambiguas", () => {
    expect(issue({ partidas: [] })).toMatch(/al menos una partida/);
    expect(issue({ partidas: "x" })).not.toBeNull();
    expect(issue({ partidas: Array.from({ length: MAX_PARTIDAS + 1 }, (_, i) => ({ partida: i, cantidad: 1 })) })).toMatch(/Máximo/);
    expect(issue({ partidas: [{ partida: 0, conceptoId: "imp-grietas", cantidad: 1 }] })).toMatch(/no las dos/);
    expect(issue({ partidas: [{ cantidad: 1 }] })).toMatch(/no las dos/);
    expect(issue({ partidas: [{ partida: -1, cantidad: 1 }] })).toMatch(/Partida inválida/);
    expect(issue({ partidas: [{ partida: 1.5, cantidad: 1 }] })).toMatch(/Partida inválida/);
  });
});

describe("aplicarPartidas", () => {
  it("cambia cantidades, quita y agrega, con precios del servidor y los totales del agente", () => {
    const r = aplicarPartidas(base(), [{ partida: 1, cantidad: 80 }, { conceptoId: "imp-grietas", cantidad: 12 }], CATALOG);
    expect(r.items.map((i) => [i.descripcion, i.cantidad, i.precioUnitario, i.total])).toEqual([
      ["Impermeabilizante acrílico 5 años (3 capas)", 80, 210, 16800],
      ["Sellado de grietas y fisuras", 12, 180, 2160],
    ]);
    // Lo que ya estaba conserva su costo guardado.
    expect(r.items[0].costoUnitario).toBe(120);
    expect(r).toMatchObject({ subtotal: 18960, iva: 3033.6, total: 21993.6, anticipo: 10996.8 });
    expect(r).toMatchObject(calcularTotales(r.items));
  });

  it("una partida sin cambio queda igual; con cantidad nueva pierde el cálculo de Coti", () => {
    const igual = aplicarPartidas(base(), [{ partida: 0, cantidad: 78 }], CATALOG);
    expect(igual.items[0]).toEqual(items[0]);
    const cambiada = aplicarPartidas(base(), [{ partida: 0, cantidad: 70 }], CATALOG);
    expect(cambiada.items[0]).toEqual({ descripcion: items[0].descripcion, cantidad: 70, unidad: "m²", precioUnitario: 35, total: 2450, costoUnitario: 20 });
  });

  it("redondea la cantidad a centavos", () => {
    expect(aplicarPartidas(base(), [{ partida: 0, cantidad: 10.456 }], CATALOG).items[0].cantidad).toBe(10.46);
  });

  it("rechaza ids que no existen, partidas fuera de rango, repetidas y cantidades sobre el tope", () => {
    const err = (fn: () => unknown) => {
      try {
        fn();
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).status).toBe(400);
        return (e as AppError).message;
      }
      throw new Error("no lanzó");
    };
    expect(err(() => aplicarPartidas(base(), [{ conceptoId: "no-existe", cantidad: 1 }], CATALOG))).toMatch(/Mis precios/);
    expect(err(() => aplicarPartidas(base(), [{ partida: 5, cantidad: 1 }], CATALOG))).toMatch(/ya no está/);
    expect(err(() => aplicarPartidas(base(), [{ partida: 0, cantidad: 1 }, { partida: 0, cantidad: 2 }], CATALOG))).toMatch(/dos veces/);
    expect(err(() => aplicarPartidas(base(), [{ conceptoId: "imp-grietas", cantidad: 1 }, { conceptoId: "imp-grietas", cantidad: 1 }], CATALOG))).toMatch(/dos veces/);
    expect(err(() => aplicarPartidas(base(), [{ partida: 0, cantidad: 1 }, { conceptoId: "imp-limpieza", cantidad: 1 }], CATALOG))).toMatch(/ya está/);
    expect(err(() => aplicarPartidas(base(), [{ partida: 0, cantidad: 5001 }], CATALOG))).toMatch(/no puede pasar de 5,000 m²/);
    // La unidad va en plural: «20 servicios», no «20 servicio».
    expect(err(() => aplicarPartidas(base(), [{ conceptoId: "plo-visita", cantidad: 21 }], CATALOG))).toMatch(/no puede pasar de 20 servicios\./);
    expect(err(() => aplicarPartidas(base(), [{ conceptoId: "imp-refuerzo-tinaco", cantidad: 21 }], CATALOG))).toMatch(/servicio/);
  });

  it("quita el faltante del concepto agregado o con cantidad cambiada; deja los demás", () => {
    const r = aplicarPartidas(base(), [{ partida: 0, cantidad: 70 }, { conceptoId: "imp-grietas", cantidad: 12 }], CATALOG);
    expect(r.faltantes).toEqual(["Confirmar si el cliente quiere acabado blanco."]);
    // Sin cambios en la partida, su faltante sigue.
    const sinCambio = aplicarPartidas(base(), [{ partida: 0, cantidad: 78 }], CATALOG);
    expect(sinCambio.faltantes).toEqual(faltantes);
  });

  it("quitarFaltantesResueltos solo empareja frases de Coti con el concepto entre comillas", () => {
    const fs = [
      ...faltantes,
      "No está en tu catálogo: Sellado de grietas y fisuras",
      "No encontré conceptos de tu catálogo para este trabajo: completa la cotización después de la visita.",
    ];
    expect(quitarFaltantesResueltos(fs, ["Sellado de grietas y fisuras"], true)).toEqual([
      faltantes[1],
      faltantes[2],
      "No está en tu catálogo: Sellado de grietas y fisuras",
    ]);
    expect(quitarFaltantesResueltos(fs, [], false)).toEqual(fs);
  });
});

describe("preguntasDeCantidad", () => {
  it("pregunta solo los faltantes de cantidad con un concepto de Mis precios que no es partida", () => {
    const fs = [
      ...faltantes,
      'Falta la cantidad de "Concepto que ya no existe" (pza): medir en la visita.',
      // Ya es partida: preguntarla duplicaría el concepto.
      'Falta la cantidad de "Limpieza y preparación de superficie" (m²): medir en la visita.',
    ];
    const r = preguntasDeCantidad(fs, CATALOG, items);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ faltante: faltantes[0], conceptoId: "imp-grietas", unidad: "ml" });
    expect(r[0].limite).toBeGreaterThan(0);
    expect(preguntasDeCantidad(undefined, CATALOG, items)).toEqual([]);
  });

  it("al guardar la cantidad con el PATCH de partidas, el faltante desaparece", () => {
    const [p] = preguntasDeCantidad(faltantes, CATALOG, items);
    const r = aplicarPartidas(base(), [{ partida: 0, cantidad: 78 }, { partida: 1, cantidad: 78 }, { conceptoId: p.conceptoId, cantidad: 9 }], CATALOG);
    expect(r.items).toHaveLength(3);
    expect(r.faltantes).not.toContain(p.faltante);
  });
});

describe("PATCH /api/quotes/[id] · editar partidas", () => {
  it("guarda en borrador, recalcula y la respuesta no trae costos", async () => {
    const malla = await addConcept({ categoria: "Impermeabilización", concepto: "Malla de refuerzo", unidad: "m²", precio: 60, costo: 25 });
    await insertQuote(base());
    const res = await patch("ed-1", { partidas: [{ partida: 1, cantidad: 78 }, { conceptoId: malla.id, cantidad: 10 }] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toMatch(/costoUnitario/);
    expect(body.quote).toMatchObject({ subtotal: 16980, iva: 2716.8, total: 19696.8, anticipo: 9848.4 });

    // Lo guardado sí conserva los costos: la ganancia estimada del dueño se recalcula sola.
    const saved = await getQuote("ed-1");
    expect(saved?.items.map((i) => i.costoUnitario)).toEqual([120, 25]);
    expect(saved?.total).toBe(19696.8);
  });

  it("aplica en enviada", async () => {
    await insertQuote({ ...base(), status: "enviada" });
    expect((await patch("ed-1", { partidas: [{ partida: 0, cantidad: 1 }] })).status).toBe(200);
  });

  it("no aplica en aceptada, anticipo pagado ni perdida", async () => {
    for (const status of ["aceptada", "anticipo_pagado", "perdida"] as const) {
      const id = `ed-${status}`;
      await insertQuote({ ...base(), id, status });
      const res = await patch(id, { partidas: [{ partida: 0, cantidad: 1 }] });
      expect(res.status, status).toBe(400);
      expect((await res.json()).error).toMatch(/borrador o enviada/);
      expect((await getQuote(id))?.total).toBe(22167.6);
    }
  });

  it("rechaza precios del cliente e ids desconocidos sin cambiar nada", async () => {
    await insertQuote(base());
    expect((await patch("ed-1", { partidas: [{ partida: 0, cantidad: 1, precioUnitario: 1 }] })).status).toBe(400);
    const res = await patch("ed-1", { partidas: [{ conceptoId: "inventado", cantidad: 1 }] });
    expect(res.status).toBe(400);
    expect((await getQuote("ed-1"))?.total).toBe(22167.6);
  });

  it("las cotizaciones de ejemplo siguen protegidas", async () => {
    vi.stubEnv("COTI_PROTECT_SEEDS", "true");
    const res = await patch("seed-2", { partidas: [{ partida: 0, cantidad: 1 }] });
    expect(res.status).toBe(403);
    expect((await getQuote("seed-2"))?.items).toHaveLength(2);
  });

  it("404 si no existe", async () => {
    expect((await patch("no-existe", { partidas: [{ partida: 0, cantidad: 1 }] })).status).toBe(404);
  });
});
