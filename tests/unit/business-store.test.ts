import { describe, expect, it } from "vitest";
import { negocioDeUsuario, negocioPorId, saveBusiness, terminarBienvenida } from "@/lib/business-store";
import { clabeValida, negocioInputSchema } from "@/lib/negocio-input";
import { cuenta, entrar, setupDb } from "./helpers";

setupDb();

const datos = (over: Record<string, unknown> = {}) =>
  negocioInputSchema.parse({
    nombre: "Climas del Bajío",
    responsable: "Marta Ruiz",
    telefono: "477 123 4567",
    ciudad: "León, Guanajuato",
    giro: "Climas y refrigeración",
    condicionesPago: "50% de anticipo y 50% al terminar.",
    garantia: "6 meses en instalación.",
    vigenciaDias: "20",
    anticipoPct: "30",
    ...over,
  });

describe("datos del negocio", () => {
  it("una cuenta nueva no tiene negocio hasta que lo guarda, y queda sin terminar la bienvenida", async () => {
    const { userId } = await entrar("nueva@ejemplo.mx");
    expect(await negocioDeUsuario(userId)).toBeUndefined();

    const n = await saveBusiness(userId, datos());
    expect(n).toMatchObject({ nombre: "Climas del Bajío", vigenciaDias: 20, bienvenida: false, clabe: "" });
    await terminarBienvenida(n.id);
    expect((await negocioPorId(n.id))?.bienvenida).toBe(true);
  });

  it("guardar otra vez actualiza el mismo negocio y no repite la bienvenida", async () => {
    const { userId, negocioId } = cuenta();
    const n = await saveBusiness(userId, datos({ nombre: "Climas del Bajío Norte" }));
    expect(n.id).toBe(negocioId);
    expect(n.bienvenida).toBe(true);
    expect((await negocioDeUsuario(userId))?.nombre).toBe("Climas del Bajío Norte");
  });
});

describe("negocioInputSchema", () => {
  const valido = (over: Record<string, unknown>) => negocioInputSchema.safeParse({ ...datos(), ...over }).success;

  it("valida teléfono, vigencia y campos obligatorios", () => {
    expect(valido({ telefono: "123" })).toBe(false);
    expect(valido({ telefono: "(33) 3615-2048 ext. 5" })).toBe(false);
    expect(valido({ telefono: "33 3615 2048" })).toBe(true);
    expect(valido({ telefono: "+52 33 3615 2048" })).toBe(true);
    expect(valido({ telefono: "+52 1 33 3615 2048" })).toBe(true);
    expect(valido({ vigenciaDias: 0 })).toBe(false);
    expect(valido({ vigenciaDias: 2.5 })).toBe(false);
    for (const anticipoPct of [0, 101, 33.3, ""]) expect(valido({ anticipoPct }), String(anticipoPct)).toBe(false);
    expect(valido({ nombre: " " })).toBe(false);
    expect(valido({ giro: "", responsable: "" })).toBe(true);
  });

  it("acepta una CLABE con espacios y rechaza una con un dígito cambiado", () => {
    expect(datos({ clabe: "0321 8000 0118 3597 19" }).clabe).toBe("032180000118359719");
    expect(clabeValida("032180000118359719")).toBe(true);
    expect(clabeValida("032180000118359718")).toBe(false);
    expect(valido({ clabe: "032180000118359718" })).toBe(false);
    expect(valido({ clabe: "12345" })).toBe(false);
    expect(valido({ clabe: "" })).toBe(true);
  });

  it("revisa el correo y deja el RFC en mayúsculas", () => {
    expect(valido({ correo: "no-es-correo" })).toBe(false);
    expect(datos({ rfc: "ruma800101ab1" }).rfc).toBe("RUMA800101AB1");
  });
});
