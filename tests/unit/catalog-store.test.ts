import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CATALOG } from "@/lib/catalog";
import { CATALOG_LIMITS, conceptoInputSchema, type ConceptoInput } from "@/lib/catalog-input";
import { addConcept as agregar, deleteConcept, importConcepts, listCatalog, updateConcept } from "@/lib/catalog-store";
import { AppError } from "@/lib/errors";
import { crearCuenta, cuenta, setupDb } from "./helpers";

setupDb();

const yo = () => cuenta().negocioId;
const addConcept = (c: ConceptoInput) => agregar(yo(), c);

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

describe("precios guardados de un negocio", () => {
  it("agrega un concepto en una categoría nueva con id estable y costo", async () => {
    const c = await addConcept(input());
    expect(c.id).toMatch(/^instalacion-de-minisplit-1-ton-[0-9a-f]{6}$/);
    expect(c).toMatchObject({ categoria: "Climas", unidad: "servicio", precio: 2800, costo: 1900 });
    const lista = await listCatalog(yo());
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
    const editado = await updateConcept(yo(), c.id, input({ precio: 3100, costo: undefined }));
    expect(editado).toMatchObject({ id: c.id, precio: 3100 });
    expect(editado).not.toHaveProperty("costo");
    expect(await updateConcept(yo(), "no-existe", input())).toBeUndefined();

    expect(await deleteConcept(yo(), c.id)).toBe(true);
    expect(await deleteConcept(yo(), c.id)).toBe(false);
    expect((await listCatalog(yo())).some((p) => p.id === c.id)).toBe(false);
  });

  it("no pasa del máximo de conceptos", async () => {
    const filas = Array.from({ length: CATALOG_LIMITS.maxConceptos }, (_, i) =>
      input({ concepto: `Concepto de prueba ${i}`, categoria: "Lote" })
    );
    const r1 = await importConcepts(yo(), filas.slice(0, 200));
    const r2 = await importConcepts(yo(), filas.slice(200));
    expect(r1.agregados.length + r2.agregados.length).toBe(CATALOG_LIMITS.maxConceptos - CATALOG.length);
    expect(r2.omitidos.at(-1)?.motivo).toMatch(/máximo/);
    expect(await listCatalog(yo())).toHaveLength(CATALOG_LIMITS.maxConceptos);

    const err = await addConcept(input()).catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.message).toMatch(/máximo/);
  });

  it("importa y omite los que ya están, sin pisar precios", async () => {
    const r = await importConcepts(yo(), [
      input(),
      input({ concepto: CATALOG[0].concepto, categoria: CATALOG[0].categoria, precio: 1 }),
      input({ concepto: "Carga de gas R410", unidad: "kg", precio: 450, costo: undefined }),
    ]);
    expect(r.agregados.map((p) => p.concepto)).toEqual(["Instalación de minisplit 1 ton", "Carga de gas R410"]);
    expect(r.omitidos).toEqual([{ concepto: CATALOG[0].concepto, motivo: expect.stringMatching(/Ya está en tu lista/) }]);
    expect((await listCatalog(yo())).find((p) => p.id === CATALOG[0].id)?.precio).toBe(CATALOG[0].precio);
  });

  it("conserva el orden en que se guardaron", async () => {
    expect((await listCatalog(yo())).map((p) => p.id)).toEqual(CATALOG.map((p) => p.id));
  });

  it("dos altas iguales a la vez dejan un solo concepto", async () => {
    const r = await Promise.allSettled([addConcept(input()), addConcept(input())]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await listCatalog(yo())).toHaveLength(CATALOG.length + 1);
  });
});

describe("cada negocio tiene su lista", () => {
  it("una cuenta nueva empieza vacía y no ve ni toca la de otra", async () => {
    const { negocioId: otro } = await crearCuenta("vecino@ejemplo.mx", { precios: false });
    expect(await listCatalog(otro)).toEqual([]);
    expect(await updateConcept(otro, CATALOG[0].id, input())).toBeUndefined();
    expect(await deleteConcept(otro, CATALOG[0].id)).toBe(false);
    expect(await listCatalog(yo())).toEqual(CATALOG);
  });

  it("el mismo concepto puede estar en dos negocios con precios distintos", async () => {
    const { negocioId: otro } = await crearCuenta("vecino@ejemplo.mx", { precios: false });
    await addConcept(input({ precio: 2800 }));
    const suyo = await agregar(otro, input({ precio: 3500 }));
    expect(await listCatalog(otro)).toEqual([suyo]);
    expect((await listCatalog(yo())).at(-1)?.precio).toBe(2800);
  });
});
