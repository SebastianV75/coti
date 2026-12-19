import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/catalog";
import {
  CATALOG_LIMITS,
  conceptoInputSchema,
  aumentoDe,
  parseMonto,
  precioConAumento,
} from "@/lib/catalog-input";
import { parseListaPegada } from "@/lib/lista-pegada";

describe("precio con costo y aumento", () => {
  it("el aumento es sobre el costo y el precio se redondea a centavos", () => {
    expect(precioConAumento(100, 30)).toBe(130);
    expect(precioConAumento(1900, 47.4)).toBe(2800.6);
    expect(precioConAumento(33.33, 10)).toBe(36.66);
    expect(precioConAumento(500, 0)).toBe(500);
  });

  it("aumentoDe es el inverso, con un decimal, y null sin costo", () => {
    expect(aumentoDe(100, 130)).toBe(30);
    expect(aumentoDe(1900, 2800)).toBe(47.4);
    expect(aumentoDe(100, 90)).toBe(-10);
    expect(aumentoDe(0, 100)).toBeNull();
    expect(aumentoDe(undefined, 100)).toBeNull();
  });

  it("parseMonto lee montos como se escriben en México o salen de Excel", () => {
    expect(parseMonto("$1,450.50")).toBe(1450.5);
    expect(parseMonto("1.450,50")).toBe(1450.5);
    expect(parseMonto("1450,5")).toBe(1450.5);
    expect(parseMonto("12,000")).toBe(12000);
    expect(parseMonto("MXN 300")).toBe(300);
    expect(parseMonto("$ 95 pesos")).toBe(95);
    expect(parseMonto("abc")).toBeNull();
    expect(parseMonto("")).toBeNull();
    expect(parseMonto(Number.NaN)).toBeNull();
  });
});

describe("conceptoInputSchema", () => {
  const ok = { concepto: "Carga de gas R410", categoria: "Climas", unidad: "kg", precio: "$450" };

  it("normaliza unidad, montos y texto", () => {
    const r = conceptoInputSchema.parse({ ...ok, unidad: "Kgs", costo: "" , concepto: "  Carga   de gas <R410> " });
    expect(r).toEqual({ concepto: "Carga de gas R410", categoria: "Climas", unidad: "kg", precio: 450 });
    expect(conceptoInputSchema.parse({ ...ok, unidad: "pza", costo: "300" })).toMatchObject({ unidad: "pieza", costo: 300 });
    expect(conceptoInputSchema.parse({ ...ok, unidad: "jornada" }).unidad).toBe("día");
    expect(conceptoInputSchema.parse({ ...ok, unidad: "hr" }).unidad).toBe("hora");
  });

  it("rechaza unidades desconocidas, precios fuera de rango y textos vacíos o largos", () => {
    const msg = (v: Record<string, unknown>) => {
      const r = conceptoInputSchema.safeParse({ ...ok, ...v });
      return r.success ? null : r.error.issues[0].message;
    };
    expect(msg({ unidad: "galaxia" })).toMatch(/Unidad no reconocida: usa m², ml/);
    expect(msg({ precio: 0 })).toMatch(/mayor que cero/);
    expect(msg({ precio: CATALOG_LIMITS.precioMax + 1 })).toMatch(/no puede pasar/);
    expect(msg({ costo: -5 })).toMatch(/negativo/);
    expect(msg({ concepto: "x" })).toMatch(/Escribe el concepto/);
    expect(msg({ concepto: "a".repeat(CATALOG_LIMITS.concepto + 1) })).toMatch(/no puede pasar de 120/);
    expect(msg({ categoria: "" })).toMatch(/Escribe la categoría/);
  });
});

describe("parseListaPegada", () => {
  it("lee TSV de Excel sin encabezado, en el orden concepto, unidad, precio, categoría, costo", () => {
    const r = parseListaPegada(
      "Instalación de minisplit 1 ton\tservicio\t$2,800\tClimas\t1900\nCarga de gas R410\tkg\t450\tClimas\n"
    );
    expect(r.separador).toBe("tab");
    expect(r.encabezado).toBe(false);
    expect(r.validas).toEqual([
      { concepto: "Instalación de minisplit 1 ton", unidad: "servicio", precio: 2800, categoria: "Climas", costo: 1900 },
      { concepto: "Carga de gas R410", unidad: "kg", precio: 450, categoria: "Climas" },
    ]);
  });

  it("detecta el encabezado y respeta el orden de sus columnas", () => {
    const r = parseListaPegada(
      "Categoría\tDescripción\tPrecio de costo\tPrecio de venta\tUnidad\nClimas\tMantenimiento de minisplit\t350\t650\tservicio"
    );
    expect(r.encabezado).toBe(true);
    expect(r.filas[0]).toMatchObject({ fila: 2, ok: true });
    expect(r.validas).toEqual([
      { concepto: "Mantenimiento de minisplit", unidad: "servicio", precio: 650, categoria: "Climas", costo: 350 },
    ]);
  });

  it("lee CSV con comillas y montos con coma, y CSV con punto y coma", () => {
    const csv = parseListaPegada('concepto,unidad,precio\n"Tubo de cobre 1/4"", rollo",ml,"1,250.00"\nCodo,pieza,35');
    expect(csv.separador).toBe("coma");
    expect(csv.encabezado).toBe(true);
    expect(csv.validas.map((v) => [v.concepto, v.precio, v.categoria])).toEqual([
      ['Tubo de cobre 1/4", rollo', 1250, "General"],
      ["Codo", 35, "General"],
    ]);

    const pc = parseListaPegada("Resane de muro;m²;40,50;Pintura\nLija;pieza;12;Pintura");
    expect(pc.separador).toBe("punto y coma");
    expect(pc.validas.map((v) => v.precio)).toEqual([40.5, 12]);
  });

  it("marca filas inválidas con el motivo y no las carga", () => {
    const r = parseListaPegada(
      [
        "Instalación de minisplit\tservicio\t2800\tClimas",
        "Sin precio\tservicio",
        "Mantenimiento\tgalaxia\t300",
        "Gratis\tservicio\t0",
        "Instalación de minisplit\tservicio\t2900\tclimas",
      ].join("\n")
    );
    expect(r.validas).toHaveLength(1);
    const errores = r.filas.filter((f) => !f.ok).map((f) => (f.ok ? "" : `${f.fila}: ${f.motivo}`));
    expect(errores).toEqual([
      "2: Falta el precio.",
      expect.stringMatching(/^3: Unidad no reconocida/),
      "4: El precio debe ser mayor que cero.",
      "5: Repetido: ya viene más arriba en lo que pegaste.",
    ]);
  });

  it("avisa de los conceptos que ya están en la lista", () => {
    const seed = CATALOG[0];
    const r = parseListaPegada(`${seed.concepto}\t${seed.unidad}\t1\t${seed.categoria}`, { existentes: CATALOG });
    expect(r.validas).toEqual([]);
    expect(r.filas[0]).toMatchObject({ ok: false, motivo: expect.stringMatching(/^Ya está en tu lista/) });
  });

  it("no lee más de las filas permitidas por importación", () => {
    const texto = Array.from({ length: CATALOG_LIMITS.maxFilasImportacion + 5 }, (_, i) => `Concepto ${i}\tpieza\t10`).join("\n");
    const r = parseListaPegada(texto);
    expect(r.validas).toHaveLength(CATALOG_LIMITS.maxFilasImportacion);
    expect(r.filas.filter((f) => !f.ok)).toHaveLength(5);
  });

  it("texto vacío no produce filas", () => {
    expect(parseListaPegada("  \n\n").filas).toEqual([]);
  });
});
