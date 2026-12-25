import { afterEach, describe, expect, it, vi } from "vitest";
import { businessContact, calculationText, hasEmoji, longDate, money, money2, moneyExact, number, relative, round2, shortDate, mxPhone, unitPlural } from "@/lib/format";

const norm = (s: string) => s.replace(/ /g, " ");

describe("moneyExact", () => {
  it("shows the cents only when there are some", () => {
    expect(norm(moneyExact(8.4))).toBe("$8.40");
    expect(norm(moneyExact(12.5))).toBe("$12.50");
    expect(norm(moneyExact(1234.05))).toBe("$1,234.05");
    expect(norm(moneyExact(450))).toBe("$450");
    expect(norm(moneyExact(26355))).toBe("$26,355");
    expect(norm(moneyExact(7.999))).toBe("$8");
    expect(moneyExact(NaN)).toBe("—");
  });
});

describe("money", () => {
  it("formats Mexican pesos without cents", () => {
    expect(norm(money(26355.2))).toBe("$26,355");
    expect(norm(money(0))).toBe("$0");
    expect(norm(money(1234567))).toBe("$1,234,567");
  });

  it("rounds to the nearest peso", () => {
    expect(norm(money(2204.4))).toBe("$2,204");
    expect(norm(money(2204.6))).toBe("$2,205");
  });

  it("compact mode uses k from a thousand", () => {
    expect(money(26355, true)).toBe("$26.4k");
    expect(money(999, true)).toBe("$999");
    expect(money(-5000, true)).toBe("$-5k");
  });

  it("does not blow up with non-numeric values", () => {
    expect(money(NaN)).toBe("—");
    expect(money(Infinity)).toBe("—");
    expect(money2(NaN)).toBe("—");
  });
});

describe("money2", () => {
  it("always shows cents", () => {
    expect(norm(money2(13177.6))).toBe("$13,177.60");
    expect(norm(money2(450))).toBe("$450.00");
  });
});

describe("thousands grouping", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("keeps the comma on four-digit amounts even if es-MX only groups from five digits", async () => {
    const RealNumberFormat = Intl.NumberFormat;
    class OldEsMxNumberFormat extends RealNumberFormat {
      format(value: number | bigint) {
        const formatted = super.format(value);
        const grouped = formatted.match(/\d[\d,]*/);
        if (!grouped) return formatted;
        const digits = grouped[0].replace(/,/g, "");
        // Chromium 90's es-MX data leaves 1,000–9,999 without a thousands comma.
        if (digits.length === 4) return formatted.replace(grouped[0], digits);
        return formatted;
      }
    }
    vi.stubGlobal("Intl", {
      NumberFormat: OldEsMxNumberFormat,
      DateTimeFormat: Intl.DateTimeFormat,
    });
    vi.resetModules();
    const format = await import("@/lib/format");
    expect(format.money2(8676.8)).toBe("$8,676.80");
    expect(format.money2(5760)).toBe("$5,760.00");
    expect(format.money2(-8676.8)).toBe("-$8,676.80");
    expect(format.money(8676.8)).toBe("$8,677");
    expect(format.money(5760)).toBe("$5,760");
    expect(format.moneyExact(1234.05)).toBe("$1,234.05");
    expect(format.number(8676.8)).toBe("8,676.8");
    expect(format.money2(0)).toBe("$0.00");
    expect(format.money2(26355.2)).toBe("$26,355.20");
    expect(format.money2(1234567.89)).toBe("$1,234,567.89");
    expect(format.money(1234567, true)).toBe("$1,234.6k");
  });
});

describe("fechas", () => {
  const iso = "2026-12-12T18:00:00.000Z";

  it("long date in Spanish", () => {
    expect(longDate(iso)).toMatch(/12 de diciembre de 2026/);
  });

  it("short date in Spanish", () => {
    expect(shortDate(iso)).toMatch(/12/);
    expect(shortDate(iso).toLowerCase()).toMatch(/dic/);
  });

  it("an invalid date does not throw an error", () => {
    expect(longDate("no-es-fecha")).toBe("—");
    expect(shortDate("")).toBe("—");
    expect(relative("xx")).toBe("—");
  });
});

describe("relative", () => {
  afterEach(() => vi.useRealTimers());

  it("describes how long ago", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-12T12:00:00Z"));
    const ago = (days: number) => new Date(Date.now() - days * 86400000 - 1000).toISOString();
    expect(relative(new Date().toISOString())).toBe("hoy");
    expect(relative(ago(1))).toBe("ayer");
    expect(relative(ago(3))).toBe("hace 3 días");
    expect(relative(ago(14))).toBe("hace 2 sem");
    expect(relative(ago(35))).toBe("hace 1 mes");
    expect(relative(ago(65))).toBe("hace 2 meses");
  });

  it("counts calendar days in Mexico, not 24-hour periods", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-12T14:00:00Z")); // 8:00
    expect(relative("2026-12-12T05:00:00Z")).toBe("ayer"); // 23:00 of the 11th
    expect(relative("2026-12-12T06:30:00Z")).toBe("hoy");
  });

});

describe("calculoTexto", () => {
  it("joins calculation and source in a short line", () => {
    expect(calculationText({ calculation: "8 × 12 = 96 m²", source: "photo" })).toBe("8 × 12 = 96 m² · de la foto");
    expect(calculationText({ calculation: "dicho en la nota", source: "note" })).toBe("dicho en la nota · de la nota");
    expect(calculationText({ source: "estimate" })).toBe("estimado, confirmar en la visita");
    expect(calculationText({ conversion: "350 cm → 3.5 ml", source: "note" })).toBe("350 cm → 3.5 ml");
  });

  it("what was said in the note without calculation and old line items carry no line", () => {
    expect(calculationText({ source: "note" })).toBeNull();
    expect(calculationText({})).toBeNull();
  });
});

describe("telefonoMx", () => {
  it("formats Mexican numbers with or without country code", () => {
    expect(mxPhone("5213318425590")).toBe("33 1842 5590");
    expect(mxPhone("523344556677")).toBe("33 4455 6677");
    expect(mxPhone("3312345678")).toBe("33 1234 5678");
    expect(mxPhone("4421234567")).toBe("442 123 4567");
  });

  it("leaves as it came what is not a 10-digit number", () => {
    expect(mxPhone(" 12345 ")).toBe("12345");
    expect(mxPhone("")).toBe("");
  });
});

describe("unidadPlural", () => {
  it("pluralizes the units that are words", () => {
    expect(unitPlural(20, "servicio")).toBe("servicios");
    expect(unitPlural(3, "punto")).toBe("puntos");
    expect(unitPlural(2, "unidad")).toBe("unidades");
    expect(unitPlural(120, "día")).toBe("días");
    expect(unitPlural(1, "servicio")).toBe("servicio");
  });

  it("does not touch the abbreviations", () => {
    expect(unitPlural(5000, "m²")).toBe("m²");
    expect(unitPlural(300, "ml")).toBe("ml");
    expect(unitPlural(10, "kg")).toBe("kg");
    expect(unitPlural(4, "pza")).toBe("pza");
  });
});

describe("number / round2", () => {
  it("separates thousands, keeps up to two decimals and does not print invalid values", () => {
    expect(number(1234.5)).toBe("1,234.5");
    expect(number(3.14159)).toBe("3.14");
    expect(number(Number.NaN)).toBe("—");
  });

  it("rounds to cents", () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(2204.4449)).toBe(2204.44);
  });
});

describe("round2", () => {
  it.each([
    [0.03 * 9.5, 0.29],
    [0.01 * 401.5, 4.02],
    [1.005, 1.01],
    [2.5, 2.5],
    [123456789.125, 123456789.13],
  ])("half a cent goes up in spite of binary noise: %d", (n, expected) => {
    expect(round2(n)).toBe(expected);
  });

  it("matches exact integer arithmetic for quantities and prices with cents", () => {
    for (let q = 1; q <= 400; q += 3) {
      for (let p = 5; p <= 60_000; p += 335) {
        const exact = Number((BigInt(q) * BigInt(p) * 2n + 100n) / 200n) / 100;
        expect(round2((q / 100) * (p / 100))).toBe(exact);
      }
    }
  });
});

describe("hasEmoji", () => {
  it("tells emojis from the signs of brands, numbers and measures", () => {
    for (const text of ["Azotea 🎨", "Listo ✔️", "👨‍👩‍👧", "🇲🇽"]) expect(hasEmoji(text), text).toBe(true);
    for (const text of ["Sika® Fester™ ©", "Tubo 1/2\" #3 × 20 m²", "→ 90°", ""]) expect(hasEmoji(text), text).toBe(false);
  });
});

describe("businessContact", () => {
  it("joins city and phone, and keeps the number together", () => {
    expect(businessContact({ city: " Guadalajara ", phone: "3336152048" })).toBe("Guadalajara · Tel.\u00a033\u00a03615\u00a02048");
  });
  it("leaves out what is missing", () => {
    expect(businessContact({ city: "", phone: " 33 36" })).toBe("Tel.\u00a033\u00a036");
    expect(businessContact({ city: "Tepic", phone: " " })).toBe("Tepic");
    expect(businessContact({ city: "", phone: "" })).toBe("");
  });
});
