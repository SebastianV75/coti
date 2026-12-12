import { promises as fs } from "fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BUSINESS, getBusiness } from "@/lib/business";
import { businessFile, readSavedBusiness, saveBusiness } from "@/lib/business-store";
import { AppError } from "@/lib/errors";
import { negocioInputSchema } from "@/lib/negocio-input";
import { BUSINESS_LOCKED_MESSAGE } from "@/lib/security/catalog-guard";
import { setupTempData } from "./helpers";

setupTempData();

const datos = () =>
  negocioInputSchema.parse({
    nombre: "Climas del Bajío",
    responsable: "Marta Ruiz",
    telefono: "477 123 4567",
    ciudad: "León, Guanajuato",
    giro: "Climas y refrigeración",
    condicionesPago: "50% de anticipo y 50% al terminar.",
    garantia: "6 meses en instalación.",
    vigenciaDias: "20",
  });

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("datos del negocio (negocio.json)", () => {
  it("sin archivo no hay datos guardados y se usan el entorno y los valores por defecto", () => {
    expect(readSavedBusiness()).toEqual({});
    expect(getBusiness({})).toEqual(DEFAULT_BUSINESS);
    expect(getBusiness({ COTI_NEGOCIO_NOMBRE: "Del entorno" }).nombre).toBe("Del entorno");
  });

  it("lo guardado gana al entorno, y el entorno a los valores por defecto", async () => {
    await saveBusiness(datos());
    const env = { COTI_NEGOCIO_NOMBRE: "Del entorno", COTI_NEGOCIO_RFC: "RUMA800101AB1", COTI_GARANTIA: "otra" };
    const b = getBusiness(env);
    expect(b).toMatchObject({
      nombre: "Climas del Bajío",
      giro: "Climas y refrigeración",
      vigenciaDias: 20,
      garantia: "6 meses en instalación.",
      rfc: "RUMA800101AB1",
    });
    // Un campo que no se guardó (parcial) cae al entorno.
    expect(getBusiness(env, { nombre: "Solo nombre" })).toMatchObject({ nombre: "Solo nombre", garantia: "otra" });
    expect(getBusiness({}, {}).giro).toBe("");
  });

  it("vuelve a leer el archivo cuando cambia e ignora uno dañado", async () => {
    await saveBusiness(datos());
    expect(readSavedBusiness().nombre).toBe("Climas del Bajío");
    await saveBusiness({ ...datos(), nombre: "Climas del Bajío Norte" });
    expect(readSavedBusiness().nombre).toBe("Climas del Bajío Norte");

    await fs.writeFile(businessFile(), "{dañado");
    expect(readSavedBusiness()).toEqual({});
    await fs.writeFile(businessFile(), JSON.stringify({ nombre: "<x>", vigenciaDias: 9999 }));
    expect(readSavedBusiness()).toEqual({});
  });

  it("con la protección de la demo no se guarda (403) y no se crea el archivo", async () => {
    vi.stubEnv("COTI_PROTECT_SEEDS", "true");
    const err = await saveBusiness(datos()).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(403);
    expect(err.message).toBe(BUSINESS_LOCKED_MESSAGE);
    await expect(fs.stat(businessFile())).rejects.toThrow();
  });

  it("valida teléfono, vigencia y campos obligatorios", () => {
    const base = { ...datos() } as Record<string, unknown>;
    expect(negocioInputSchema.safeParse({ ...base, telefono: "123" }).success).toBe(false);
    expect(negocioInputSchema.safeParse({ ...base, vigenciaDias: 0 }).success).toBe(false);
    expect(negocioInputSchema.safeParse({ ...base, vigenciaDias: 2.5 }).success).toBe(false);
    expect(negocioInputSchema.safeParse({ ...base, nombre: " " }).success).toBe(false);
    expect(negocioInputSchema.safeParse({ ...base, giro: "", responsable: "" }).success).toBe(true);
  });
});
