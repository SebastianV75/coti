import { describe, expect, it } from "vitest";
import { totalConLetra } from "@/lib/numero-letra";

describe("totalConLetra", () => {
  it.each([
    [0, "Cero pesos 00/100 M.N."],
    [1, "Un peso 00/100 M.N."],
    [2, "Dos pesos 00/100 M.N."],
    [15, "Quince pesos 00/100 M.N."],
    [21, "Veintiún pesos 00/100 M.N."],
    [31, "Treinta y un pesos 00/100 M.N."],
    [100, "Cien pesos 00/100 M.N."],
    [101, "Ciento un pesos 00/100 M.N."],
    [999, "Novecientos noventa y nueve pesos 00/100 M.N."],
    [1000, "Mil pesos 00/100 M.N."],
    [1001, "Mil un pesos 00/100 M.N."],
    [2000, "Dos mil pesos 00/100 M.N."],
    [21000, "Veintiún mil pesos 00/100 M.N."],
    [100000, "Cien mil pesos 00/100 M.N."],
    [18560.5, "Dieciocho mil quinientos sesenta pesos 50/100 M.N."],
    [26355.2, "Veintiséis mil trescientos cincuenta y cinco pesos 20/100 M.N."],
    [1000000, "Un millón de pesos 00/100 M.N."],
    [1000001, "Un millón un pesos 00/100 M.N."],
    [2500000, "Dos millones quinientos mil pesos 00/100 M.N."],
    [21000000, "Veintiún millones de pesos 00/100 M.N."],
    [1.05, "Un peso 05/100 M.N."],
    [0.5, "Cero pesos 50/100 M.N."],
  ])("%s", (monto, esperado) => {
    expect(totalConLetra(monto)).toBe(esperado);
  });

  it("redondea los centavos sin perder el acarreo", () => {
    expect(totalConLetra(99.999)).toBe("Cien pesos 00/100 M.N.");
    expect(totalConLetra(1234.567)).toBe("Mil doscientos treinta y cuatro pesos 57/100 M.N.");
  });

  it("devuelve vacío con valores no finitos", () => {
    expect(totalConLetra(NaN)).toBe("");
    expect(totalConLetra(Infinity)).toBe("");
  });
});
