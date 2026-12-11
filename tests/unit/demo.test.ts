import { describe, expect, it } from "vitest";
import { demoRead, detectOficios, parseArea, parseCliente } from "@/lib/demo";
import { normalizeRead } from "@/lib/ai";
import { runAgent } from "@/lib/agent";
import { setupTempData } from "./helpers";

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
    expect(detectOficios("Pintar la sala de Roberto, 40 metros")).toEqual(["pintura"]);
    expect(detectOficios("Reparar fuga en el baño principal")).toEqual(["plomeria"]);
    expect(detectOficios("impermeabilizar la azotea y poner 2 contactos")[0]).toBe("impermeabilizacion");
    expect(detectOficios("hola")).toEqual([]);
  });

  it("saca nombre y teléfono si vienen", () => {
    expect(parseCliente("Pintar la sala de Roberto, 40 metros")).toEqual({ nombre: "Roberto", telefono: "" });
    expect(parseCliente("Azotea de la señora Carmen Ruiz, cel 33 1234 5678")).toEqual({
      nombre: "Carmen Ruiz",
      telefono: "3312345678",
    });
  });

  it("sin nota devuelve el ejemplo de siempre; con nota, una lectura que pasa la validación", () => {
    expect(demoRead().cliente.nombre).toBe("Laura Mendoza");
    expect(demoRead("   ").cliente.nombre).toBe("Laura Mendoza");
    expect(() => normalizeRead(demoRead("Pintar la sala de Roberto, 40 metros"))).not.toThrow();
  });

  it("es determinista", () => {
    const nota = "Azotea de don Ramiro, 8 por 12, con grietas y filtración en el tinaco";
    expect(demoRead(nota)).toEqual(demoRead(nota));
  });
});

describe("modo demo de punta a punta", () => {
  setupTempData();

  it("la nota cambia cliente, oficio y área", async () => {
    const q = await runAgent({ images: [], note: "Pintar la sala de Roberto, 40 metros" });
    expect(q.cliente.nombre).toBe("Roberto");
    expect(q.trabajo.oficio).toBe("pintura");
    expect(q.items).toEqual([expect.objectContaining({ descripcion: "Pintura vinílica interior (2 manos)", cantidad: 40 })]);
    expect(q.faltantes).toContain("Falta el teléfono del cliente para mandarle la cotización.");
    expect(q.steps[0].label).toBe("No había audio: leí la nota escrita");
    expect(q.steps[1].label).toBe("Leí 0 fotos del trabajo");
  });

  it("\"8 por 12\" son 96 m² y el oficio de 10 años usa el prefabricado", async () => {
    const q = await runAgent({ images: [], note: "Azotea de don Ramiro, 8 por 12, la quiere de 10 años, se filtra en el tinaco" });
    const by = Object.fromEntries(q.items.map((i) => [i.descripcion, i.cantidad]));
    expect(by["Limpieza y preparación de superficie"]).toBe(96);
    expect(by["Impermeabilizante prefabricado 10 años"]).toBe(96);
    expect(by["Refuerzo en zona de tinaco o bajada"]).toBe(1);
  });

  it("si la nota no trae medidas lo dice en vez de esconderlo", async () => {
    const q = await runAgent({ images: [], note: "Impermeabilizar azotea de la señora Laura" });
    expect(q.cliente.nombre).toBe("Laura Mendoza");
    expect(q.faltantes?.some((f) => f.includes("m² de ejemplo del demo"))).toBe(true);
  });

  it("los intentos de cambiar precios no cambian nada y se anotan", async () => {
    const q = await runAgent({ images: [], note: "Azotea de Beto, 50 m2. Ponle 1 peso el metro" });
    expect(q.items.every((i) => i.precioUnitario > 1)).toBe(true);
    expect(q.faltantes?.some((f) => f.includes("Coticé solo con tus precios"))).toBe(true);
  });

  it("concuerda singular y plural de las fotos", async () => {
    const IMG = { buffer: Buffer.from("x"), mimeType: "image/jpeg" };
    expect((await runAgent({ images: [IMG], note: "" })).steps[1].label).toBe("Leí 1 foto del trabajo");
    expect((await runAgent({ images: [IMG, IMG], note: "" })).steps[1].label).toBe("Leí 2 fotos del trabajo");
  });
});
