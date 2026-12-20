import { afterEach, describe, expect, it, vi } from "vitest";
import { calculationText, longDate, money, money2, number, relative, round2, shortDate, mxPhone, unitPlural } from "@/lib/format";

const norm = (s: string) => s.replace(/ /g, " ");

describe("money", () => {
  it("formatea pesos mexicanos sin centavos", () => {
    expect(norm(money(26355.2))).toBe("$26,355");
    expect(norm(money(0))).toBe("$0");
    expect(norm(money(1234567))).toBe("$1,234,567");
  });

  it("redondea al peso más cercano", () => {
    expect(norm(money(2204.4))).toBe("$2,204");
    expect(norm(money(2204.6))).toBe("$2,205");
  });

  it("modo compacto usa k desde mil", () => {
    expect(money(26355, true)).toBe("$26.4k");
    expect(money(999, true)).toBe("$999");
    expect(money(-5000, true)).toBe("$-5k");
  });

  it("no revienta con valores no numéricos", () => {
    expect(money(NaN)).toBe("—");
    expect(money(Infinity)).toBe("—");
    expect(money2(NaN)).toBe("—");
  });
});

describe("money2", () => {
  it("siempre muestra centavos", () => {
    expect(norm(money2(13177.6))).toBe("$13,177.60");
    expect(norm(money2(450))).toBe("$450.00");
  });
});

describe("fechas", () => {
  const iso = "2026-12-12T18:00:00.000Z";

  it("fecha larga en español", () => {
    expect(longDate(iso)).toMatch(/12 de diciembre de 2026/);
  });

  it("fecha corta en español", () => {
    expect(shortDate(iso)).toMatch(/12/);
    expect(shortDate(iso).toLowerCase()).toMatch(/dic/);
  });

  it("una fecha inválida no lanza error", () => {
    expect(longDate("no-es-fecha")).toBe("—");
    expect(shortDate("")).toBe("—");
    expect(relative("xx")).toBe("—");
  });
});

describe("relative", () => {
  afterEach(() => vi.useRealTimers());

  it("describe cuánto pasó", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-12T12:00:00Z"));
    const ago = (days: number) => new Date(Date.now() - days * 86400000 - 1000).toISOString();
    expect(relative(new Date().toISOString())).toBe("hoy");
    expect(relative(ago(1))).toBe("ayer");
    expect(relative(ago(3))).toBe("hace 3 días");
    expect(relative(ago(14))).toBe("hace 2 sem");
    expect(relative(ago(65))).toBe("hace 2 meses");
  });

});

describe("calculoTexto", () => {
  it("junta cálculo y fuente en una línea corta", () => {
    expect(calculationText({ calculation: "8 × 12 = 96 m²", source: "photo" })).toBe("8 × 12 = 96 m² · de la foto");
    expect(calculationText({ calculation: "dicho en la nota", source: "note" })).toBe("dicho en la nota · de la nota");
    expect(calculationText({ source: "estimate" })).toBe("estimado, confirmar en la visita");
    expect(calculationText({ conversion: "350 cm → 3.5 ml", source: "note" })).toBe("350 cm → 3.5 ml");
  });

  it("lo dicho en la nota sin cálculo y las partidas antiguas no llevan línea", () => {
    expect(calculationText({ source: "note" })).toBeNull();
    expect(calculationText({})).toBeNull();
  });
});

describe("telefonoMx", () => {
  it("da formato a los números mexicanos con o sin lada", () => {
    expect(mxPhone("5213318425590")).toBe("33 1842 5590");
    expect(mxPhone("523344556677")).toBe("33 4455 6677");
    expect(mxPhone("3312345678")).toBe("33 1234 5678");
    expect(mxPhone("4421234567")).toBe("442 123 4567");
  });

  it("deja como llegó lo que no es un número de 10 dígitos", () => {
    expect(mxPhone(" 12345 ")).toBe("12345");
    expect(mxPhone("")).toBe("");
  });
});

describe("unidadPlural", () => {
  it("pone en plural las unidades que son palabras", () => {
    expect(unitPlural(20, "servicio")).toBe("servicios");
    expect(unitPlural(3, "punto")).toBe("puntos");
    expect(unitPlural(2, "unidad")).toBe("unidades");
    expect(unitPlural(120, "día")).toBe("días");
    expect(unitPlural(1, "servicio")).toBe("servicio");
  });

  it("no toca las abreviaturas", () => {
    expect(unitPlural(5000, "m²")).toBe("m²");
    expect(unitPlural(300, "ml")).toBe("ml");
    expect(unitPlural(10, "kg")).toBe("kg");
    expect(unitPlural(4, "pza")).toBe("pza");
  });
});

describe("numero / round2", () => {
  it("separa miles, deja hasta dos decimales y no imprime valores inválidos", () => {
    expect(number(1234.5)).toBe("1,234.5");
    expect(number(3.14159)).toBe("3.14");
    expect(number(Number.NaN)).toBe("—");
  });

  it("redondea a centavos", () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(2204.4449)).toBe(2204.44);
  });
});
