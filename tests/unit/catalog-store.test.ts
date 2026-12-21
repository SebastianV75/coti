import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CATALOG } from "@/lib/catalog";
import { CATALOG_LIMITS, conceptInputSchema, type ConceptInput } from "@/lib/catalog-input";
import { addConcept as add, deleteConcept, hasCatalogConcepts, importConcepts, listCatalog, updateConcept } from "@/lib/catalog-store";
import { AppError } from "@/lib/errors";
import { createAccount, account, setupDb } from "./helpers";

setupDb();

const me = () => account().businessId;
const addConcept = (c: ConceptInput) => add(me(), c);

const input = (over: Partial<Record<keyof ConceptInput, unknown>> = {}): ConceptInput =>
  conceptInputSchema.parse({
    concept: "Instalación de minisplit 1 ton",
    category: "Climas",
    unit: "servicio",
    price: 2800,
    cost: 1900,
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

describe("a business's saved prices", () => {
  it("adds a concept in a new category with a stable id and cost", async () => {
    const c = await addConcept(input());
    expect(c.id).toMatch(/^instalacion-de-minisplit-1-ton-[0-9a-f]{6}$/);
    expect(c).toMatchObject({ category: "Climas", unit: "servicio", price: 2800, cost: 1900 });
    const list = await listCatalog(me());
    expect(list).toHaveLength(16);
    expect(list.at(-1)).toEqual(c);
  });

  it("reuses the spelling of a category that already exists", async () => {
    const c = await addConcept(input({ category: "plomeria", concept: "Cambio de llave de paso" }));
    expect(c.category).toBe("Plomería");
  });

  it("rejects a repeated concept in the same category (409)", async () => {
    await addConcept(input());
    const err = await addConcept(input({ concept: "  INSTALACIÓN de minisplit 1 ton " })).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(409);
    expect(err.message).toMatch(/Ya tienes/);
    // In another category it is allowed.
    await expect(addConcept(input({ category: "Refrigeración" }))).resolves.toBeTruthy();
  });

  it("edits without changing the id and deletes", async () => {
    const c = await addConcept(input());
    const editedValue = await updateConcept(me(), c.id, input({ price: 3100, cost: undefined }));
    expect(editedValue).toMatchObject({ id: c.id, price: 3100 });
    expect(editedValue).not.toHaveProperty("cost");
    expect(await updateConcept(me(), "no-existe", input())).toBeUndefined();

    expect(await deleteConcept(me(), c.id)).toBe(true);
    expect(await deleteConcept(me(), c.id)).toBe(false);
    expect((await listCatalog(me())).some((p) => p.id === c.id)).toBe(false);
  });

  it("does not exceed the maximum number of concepts", async () => {
    const rows = Array.from({ length: CATALOG_LIMITS.maxConcepts }, (_, i) =>
      input({ concept: `Concepto de prueba ${i}`, category: "Lote" })
    );
    const r1 = await importConcepts(me(), rows.slice(0, 200));
    const r2 = await importConcepts(me(), rows.slice(200));
    expect(r1.added.length + r2.added.length).toBe(CATALOG_LIMITS.maxConcepts - CATALOG.length);
    expect(r2.skipped.at(-1)?.reason).toMatch(/máximo/);
    expect(await listCatalog(me())).toHaveLength(CATALOG_LIMITS.maxConcepts);

    const err = await addConcept(input()).catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.message).toMatch(/máximo/);
  });

  it("imports and skips the ones already there, without overwriting prices", async () => {
    const r = await importConcepts(me(), [
      input(),
      input({ concept: CATALOG[0].concept, category: CATALOG[0].category, price: 1 }),
      input({ concept: "Carga de gas R410", unit: "kg", price: 450, cost: undefined }),
    ]);
    expect(r.added.map((p) => p.concept)).toEqual(["Instalación de minisplit 1 ton", "Carga de gas R410"]);
    expect(r.skipped).toEqual([{ concept: CATALOG[0].concept, reason: expect.stringMatching(/Ya está en tu lista/) }]);
    expect((await listCatalog(me())).find((p) => p.id === CATALOG[0].id)?.price).toBe(CATALOG[0].price);
  });

  it("keeps the order in which they were saved", async () => {
    expect((await listCatalog(me())).map((p) => p.id)).toEqual(CATALOG.map((p) => p.id));
  });

  it("two identical adds at once leave a single concept", async () => {
    const r = await Promise.allSettled([addConcept(input()), addConcept(input())]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await listCatalog(me())).toHaveLength(CATALOG.length + 1);
  });
});

describe("each business has its own list", () => {
  it("a new account starts empty and neither sees nor touches another's", async () => {
    const { businessId: other } = await createAccount("vecino@ejemplo.mx", { prices: false });
    expect(await hasCatalogConcepts(other)).toBe(false);
    expect(await hasCatalogConcepts(me())).toBe(true);
    expect(await listCatalog(other)).toEqual([]);
    expect(await updateConcept(other, CATALOG[0].id, input())).toBeUndefined();
    expect(await deleteConcept(other, CATALOG[0].id)).toBe(false);
    expect(await listCatalog(me())).toEqual(CATALOG);
  });

  it("the same concept can be in two businesses with different prices", async () => {
    const { businessId: other } = await createAccount("vecino@ejemplo.mx", { prices: false });
    await addConcept(input({ price: 2800 }));
    const theirs = await add(other, input({ price: 3500 }));
    expect(await listCatalog(other)).toEqual([theirs]);
    expect((await listCatalog(me())).at(-1)?.price).toBe(2800);
  });
});
