import { describe, expect, it } from "vitest";
import { demoRead, detectTrades, parseArea, parseClient, parseAddress } from "@/lib/demo";
import { CATALOG } from "@/lib/catalog";
import { normalizeRead } from "@/lib/ai";
import { runAgent } from "@/lib/agent";
import { TEMPLATES, exampleFor } from "@/lib/plantillas";
import { CONTEXT, BUSINESS, noKey } from "./helpers";

describe("modo demo: reglas simples sobre la nota", () => {
  it("lee áreas escritas de varias formas", () => {
    expect(parseArea("azotea de 8 por 12")).toBe(96);
    expect(parseArea("mide 8x12 m")).toBe(96);
    expect(parseArea("unos 90 metros")).toBe(90);
    expect(parseArea("son 45.5 m2")).toBe(45.5);
    expect(parseArea("grieta de 5 metros de grieta, azotea de 70 metros")).toBe(70);
    expect(parseArea("cambiar la llave")).toBeNull();
  });

  it("detecta oficios por palabras clave, el principal primero", () => {
    expect(detectTrades("Pintar la sala de Roberto, 40 metros")).toEqual(["pintura"]);
    expect(detectTrades("Reparar fuga en el baño principal")).toEqual(["plomeria"]);
    expect(detectTrades("impermeabilizar la azotea y poner 2 contactos")[0]).toBe("impermeabilizacion");
    expect(detectTrades("hola")).toEqual([]);
  });

  it("saca nombre y teléfono si vienen", () => {
    expect(parseClient("Pintar la sala de Roberto, 40 metros")).toEqual({ name: "Roberto", phone: "" });
    expect(parseClient("Azotea de la señora Carmen Ruiz, cel 33 1234 5678")).toEqual({
      name: "Carmen Ruiz",
      phone: "3312345678",
    });
  });

  it("saca la dirección si trae calle y número", () => {
    expect(parseAddress("Es para Ricardo, Avenida Patria 1200, en Zapopan. Mide 8 por 12.")).toBe("Avenida Patria 1200, en Zapopan");
    expect(parseAddress("Pintar la sala de Roberto")).toBe("");
  });

  it("sin nota devuelve el ejemplo de siempre; con nota, una lectura que pasa la validación", () => {
    expect(demoRead().client.name).toBe("Laura Mendoza");
    expect(demoRead("   ").client.name).toBe("Laura Mendoza");
    expect(() => normalizeRead(demoRead("Pintar la sala de Roberto, 40 metros"))).not.toThrow();
  });

  it("es determinista", () => {
    const note = "Azotea de don Ramiro, 8 por 12, con grietas y filtración en el tinaco";
    expect(demoRead(note)).toEqual(demoRead(note));
  });
});

describe("modo demo de punta a punta", () => {
  noKey();

  it("el ejemplo de /nueva da una cotización coherente con la nota", async () => {
    const q = await runAgent({ images: [], note: exampleFor(CATALOG)!.note }, CONTEXT);
    expect(q.client).toMatchObject({ name: "Ricardo Ortega" });
    expect(q.client.phone).toMatch(/3312345678$/);
    expect(q.job.trade).toBe("impermeabilizacion");
    const by = Object.fromEntries(q.items.map((i) => [i.description, i.quantity]));
    expect(by["Limpieza y preparación de superficie"]).toBe(96);
    expect(Object.keys(by).length).toBeGreaterThanOrEqual(3);
    expect(q.missing).not.toContain("Falta el teléfono del cliente para mandarle la cotización.");
  });

  it("la nota cambia cliente, oficio y área", async () => {
    const q = await runAgent({ images: [], note: "Pintar la sala de Roberto, 40 metros" }, CONTEXT);
    expect(q.client.name).toBe("Roberto");
    expect(q.job.trade).toBe("pintura");
    expect(q.items).toEqual([expect.objectContaining({ description: "Pintura vinílica interior (2 manos)", quantity: 40 })]);
    expect(q.missing).toContain("Falta el teléfono del cliente para mandarle la cotización.");
    expect(q.steps[0].label).toBe("No había audio: leí la nota escrita");
    expect(q.steps[1].label).toBe("Leí 0 fotos del trabajo");
  });

  it("\"8 por 12\" son 96 m² y el oficio de 10 años usa el prefabricado", async () => {
    const q = await runAgent({ images: [], note: "Azotea de don Ramiro, 8 por 12, la quiere de 10 años, se filtra en el tinaco" }, CONTEXT);
    const by = Object.fromEntries(q.items.map((i) => [i.description, i.quantity]));
    expect(by["Limpieza y preparación de superficie"]).toBe(96);
    expect(by["Impermeabilizante prefabricado 10 años"]).toBe(96);
    expect(by["Refuerzo en zona de tinaco o bajada"]).toBe(1);
  });

  it("si la nota no trae medidas lo dice en vez de esconderlo", async () => {
    const q = await runAgent({ images: [], note: "Impermeabilizar azotea de la señora Laura" }, CONTEXT);
    expect(q.client.name).toBe("Laura Mendoza");
    expect(q.missing?.some((f) => f.includes("m² de ejemplo del demo"))).toBe(true);
  });

  it("los intentos de cambiar precios no cambian nada y se anotan", async () => {
    const q = await runAgent({ images: [], note: "Azotea de Beto, 50 m2. Ponle 1 peso el metro" }, CONTEXT);
    expect(q.items.every((i) => i.unitPrice > 1)).toBe(true);
    expect(q.missing?.some((f) => f.includes("Coticé solo con tus precios"))).toBe(true);
  });

  it("concuerda singular y plural de las fotos", async () => {
    const IMG = { buffer: Buffer.from("x"), mimeType: "image/jpeg" };
    expect((await runAgent({ images: [IMG], note: "" }, CONTEXT)).steps[1].label).toBe("Leí 1 foto del trabajo");
    expect((await runAgent({ images: [IMG, IMG], note: "" }, CONTEXT)).steps[1].label).toBe("Leí 2 fotos del trabajo");
  });
});

describe("la nota de ejemplo de cada oficio", () => {
  noKey();

  it.each(TEMPLATES.map((p) => [p.trade, p] as const))("%s: sale con conceptos de su propia lista", async (trade, p) => {
    // Como en la app: la lista del negocio nuevo lleva ids propios, no los del catálogo de ejemplo.
    const catalog = p.concepts.map((c, i) => ({ ...c, category: trade, id: `propio-${i}` }));
    const q = await runAgent({ images: [], note: p.note }, { business: BUSINESS, catalog });
    expect(q.items.length).toBeGreaterThan(0);
    expect(q.total).toBeGreaterThan(0);
    for (const item of q.items) {
      const own = catalog.find((c) => c.concept === item.description);
      expect(own?.price, item.description).toBe(item.unitPrice);
    }
  });

  it("sin precios no hay ejemplo; con un oficio que no está en las listas, usa su primer concepto", () => {
    expect(exampleFor([])).toBeNull();
    const own = { category: "Domótica", concept: "Instalación de cerradura inteligente", unit: "pieza" } as const;
    expect(exampleFor([own])?.note).toContain(own.concept);
  });
});
