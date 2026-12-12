import { promises as fs } from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CATALOG, SEED_CONCEPT_IDS } from "@/lib/catalog";
import { CATALOG_LIMITS, conceptoInputSchema, type ConceptoInput } from "@/lib/catalog-input";
import { addConcept, catalogFile, deleteConcept, importConcepts, listCatalog, updateConcept } from "@/lib/catalog-store";
import { AppError } from "@/lib/errors";
import { SEED_CONCEPT_LOCKED_MESSAGE } from "@/lib/security/catalog-guard";
import { setupTempData } from "./helpers";

const ctx = setupTempData();

const input = (over: Partial<Record<keyof ConceptoInput, unknown>> = {}): ConceptoInput =>
  conceptoInputSchema.parse({
    concepto: "Instalación de minisplit 1 ton",
    categoria: "Climas",
    unidad: "servicio",
    precio: 2800,
    costo: 1900,
    ...over,
  });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("catálogo guardado (catalog.json)", () => {
  it("sin archivo arranca con los 15 conceptos de ejemplo y los guarda", async () => {
    const lista = await listCatalog();
    expect(lista).toEqual(CATALOG);
    expect(SEED_CONCEPT_IDS.size).toBe(15);
    const guardado = JSON.parse(await fs.readFile(catalogFile(), "utf8"));
    expect(guardado).toHaveLength(15);
    expect(catalogFile()).toBe(path.join(ctx.dir, "catalog.json"));
  });

  it("agrega un concepto en una categoría nueva con id estable y costo", async () => {
    const c = await addConcept(input());
    expect(c.id).toMatch(/^instalacion-de-minisplit-1-ton-[0-9a-f]{6}$/);
    expect(c).toMatchObject({ categoria: "Climas", unidad: "servicio", precio: 2800, costo: 1900 });
    const lista = await listCatalog();
    expect(lista).toHaveLength(16);
    expect(lista.at(-1)).toEqual(c);
  });

  it("reutiliza la escritura de una categoría que ya existe", async () => {
    const c = await addConcept(input({ categoria: "plomeria", concepto: "Cambio de llave de paso" }));
    expect(c.categoria).toBe("Plomería");
  });

  it("rechaza un concepto repetido en la misma categoría (409)", async () => {
    await addConcept(input());
    const err = await addConcept(input({ concepto: "  INSTALACIÓN de minisplit 1 ton " })).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(409);
    expect(err.message).toMatch(/Ya tienes/);
    // En otra categoría sí se permite.
    await expect(addConcept(input({ categoria: "Refrigeración" }))).resolves.toBeTruthy();
  });

  it("edita sin cambiar el id y borra", async () => {
    const c = await addConcept(input());
    const editado = await updateConcept(c.id, input({ precio: 3100, costo: undefined }));
    expect(editado).toMatchObject({ id: c.id, precio: 3100 });
    expect(editado).not.toHaveProperty("costo");
    expect(await updateConcept("no-existe", input())).toBeUndefined();

    expect(await deleteConcept(c.id)).toBe(true);
    expect(await deleteConcept(c.id)).toBe(false);
    expect((await listCatalog()).some((p) => p.id === c.id)).toBe(false);
  });

  it("con COTI_PROTECT_SEEDS=false los de ejemplo sí se editan y borran", async () => {
    const seed = CATALOG[0];
    await expect(updateConcept(seed.id, input({ concepto: seed.concepto, categoria: seed.categoria, unidad: seed.unidad, precio: 1 }))).resolves.toMatchObject({ precio: 1 });
    await expect(deleteConcept(seed.id)).resolves.toBe(true);
  });

  it("con la protección encendida, los de ejemplo no se editan ni se borran (403) y los nuevos sí", async () => {
    vi.stubEnv("COTI_PROTECT_SEEDS", "true");
    const seed = CATALOG[0];
    for (const intento of [() => deleteConcept(seed.id), () => updateConcept(seed.id, input())]) {
      const err = await intento().catch((e) => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err.status).toBe(403);
      expect(err.message).toBe(SEED_CONCEPT_LOCKED_MESSAGE);
    }
    expect(await listCatalog()).toEqual(CATALOG);

    const propio = await addConcept(input());
    await expect(updateConcept(propio.id, input({ precio: 2950 }))).resolves.toMatchObject({ precio: 2950 });
    await expect(deleteConcept(propio.id)).resolves.toBe(true);
  });

  it("no pasa del máximo de conceptos", async () => {
    const filas = Array.from({ length: CATALOG_LIMITS.maxConceptos }, (_, i) =>
      input({ concepto: `Concepto de prueba ${i}`, categoria: "Lote" })
    );
    const r1 = await importConcepts(filas.slice(0, 200));
    const r2 = await importConcepts(filas.slice(200));
    expect(r1.agregados.length + r2.agregados.length).toBe(CATALOG_LIMITS.maxConceptos - CATALOG.length);
    expect(r2.omitidos.at(-1)?.motivo).toMatch(/máximo/);
    expect(await listCatalog()).toHaveLength(CATALOG_LIMITS.maxConceptos);

    const err = await addConcept(input()).catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.message).toMatch(/máximo/);
  });

  it("importa y omite los que ya están, sin pisar precios", async () => {
    const r = await importConcepts([
      input(),
      input({ concepto: CATALOG[0].concepto, categoria: CATALOG[0].categoria, precio: 1 }),
      input({ concepto: "Carga de gas R410", unidad: "kg", precio: 450, costo: undefined }),
    ]);
    expect(r.agregados.map((p) => p.concepto)).toEqual(["Instalación de minisplit 1 ton", "Carga de gas R410"]);
    expect(r.omitidos).toEqual([{ concepto: CATALOG[0].concepto, motivo: expect.stringMatching(/Ya está en tu lista/) }]);
    expect((await listCatalog()).find((p) => p.id === CATALOG[0].id)?.precio).toBe(CATALOG[0].precio);
  });

  it("un archivo dañado se aparta y se vuelve a sembrar; una lista vacía se respeta", async () => {
    await fs.writeFile(catalogFile(), "{no es json");
    expect(await listCatalog()).toEqual(CATALOG);
    const archivos = await fs.readdir(ctx.dir);
    expect(archivos.some((f) => /^catalog\.corrupt-\d+\.json$/.test(f))).toBe(true);

    await fs.writeFile(catalogFile(), "[]");
    expect(await listCatalog()).toEqual([]);
  });

  it("descarta entradas inválidas y lee el formato con `oficio`", async () => {
    await fs.writeFile(
      catalogFile(),
      JSON.stringify([
        { id: "viejo-1", oficio: "pintura", concepto: "Resane", unidad: "m²", precio: 40 },
        { id: "malo", concepto: "Sin precio", unidad: "m²", categoria: "X" },
        "basura",
      ])
    );
    const lista = await listCatalog();
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id: "viejo-1", categoria: "Pintura", precio: 40 });
  });
});
