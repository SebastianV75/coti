import { describe, expect, it } from "vitest";
import { address, mix } from "@/lib/client/movimiento";

describe("mezclar de ListaViva", () => {
  const key = (s: string) => s;
  const initial = ["a", "b", "c"].map((item) => ({ key: item, item, newQuote: false, exits: false }));
  const viewIt = (vs: ReturnType<typeof mix<string>>) => vs.map((v) => v.key + (v.exits ? "-" : "") + (v.newQuote ? "+" : "")).join(" ");

  it("la fila quitada se queda en su lugar mientras se cierra", () => {
    expect(viewIt(mix(initial, ["a", "c"], key))).toBe("a b- c");
    expect(viewIt(mix(initial, ["b", "c"], key))).toBe("a- b c");
    expect(viewIt(mix(initial, [], key))).toBe("a- b- c-");
  });

  it("marca como nuevas solo las que se agregan después", () => {
    expect(viewIt(mix(initial, ["a", "b", "c", "d"], key))).toBe("a b c d+");
  });

  it("una fila que vuelve antes de cerrarse deja de salir", () => {
    const isClosing = mix(initial, ["a", "c"], key);
    expect(viewIt(mix(isClosing, ["a", "b", "c"], key))).toBe("a b c");
  });
});

describe("direccion entre páginas", () => {
  it("entre pestañas sigue su orden; hacia adentro va a la derecha y de regreso a la izquierda", () => {
    expect(address("/", "/precios")).toBe(1);
    expect(address("/ayuda", "/precios")).toBe(-1);
    expect(address("/", "/cotizacion/x")).toBe(1);
    expect(address("/cotizacion/x", "/")).toBe(-1);
    expect(address("/nueva", "/cotizacion/x")).toBe(1);
  });
});
