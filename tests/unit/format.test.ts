import { afterEach, describe, expect, it, vi } from "vitest";
import { calculoTexto, inDays, longDate, money, money2, relative, shortDate } from "@/lib/format";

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
    expect(inDays("xx")).toBe(0);
  });
});

describe("relative / inDays", () => {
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

  it("inDays cuenta días hacia adelante y atrás", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-12T12:00:00Z"));
    expect(inDays("2026-12-14T12:00:00Z")).toBe(2);
    expect(inDays("2026-12-12T13:00:00Z")).toBe(1);
    expect(inDays("2026-12-10T12:00:00Z")).toBe(-2);
  });
});

describe("calculoTexto", () => {
  it("junta cálculo y fuente en una línea corta", () => {
    expect(calculoTexto({ calculo: "8 × 12 = 96 m²", fuente: "foto" })).toBe("8 × 12 = 96 m² · de la foto");
    expect(calculoTexto({ calculo: "dicho en la nota", fuente: "nota" })).toBe("dicho en la nota · de la nota");
    expect(calculoTexto({ fuente: "estimado" })).toBe("estimado, confirmar en la visita");
    expect(calculoTexto({ conversion: "350 cm → 3.5 ml", fuente: "nota" })).toBe("350 cm → 3.5 ml");
  });

  it("lo dicho en la nota sin cálculo y las partidas antiguas no llevan línea", () => {
    expect(calculoTexto({ fuente: "nota" })).toBeNull();
    expect(calculoTexto({})).toBeNull();
  });
});
