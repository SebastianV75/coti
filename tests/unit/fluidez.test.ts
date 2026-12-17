import { describe, expect, it } from "vitest";
import { direccion, mezclar } from "@/lib/client/movimiento";

describe("mezclar de ListaViva", () => {
  const clave = (s: string) => s;
  const inicial = ["a", "b", "c"].map((item) => ({ key: item, item, nueva: false, sale: false }));
  const ver = (vs: ReturnType<typeof mezclar<string>>) => vs.map((v) => v.key + (v.sale ? "-" : "") + (v.nueva ? "+" : "")).join(" ");

  it("la fila quitada se queda en su lugar mientras se cierra", () => {
    expect(ver(mezclar(inicial, ["a", "c"], clave))).toBe("a b- c");
    expect(ver(mezclar(inicial, ["b", "c"], clave))).toBe("a- b c");
    expect(ver(mezclar(inicial, [], clave))).toBe("a- b- c-");
  });

  it("marca como nuevas solo las que se agregan después", () => {
    expect(ver(mezclar(inicial, ["a", "b", "c", "d"], clave))).toBe("a b c d+");
  });

  it("una fila que vuelve antes de cerrarse deja de salir", () => {
    const cerrando = mezclar(inicial, ["a", "c"], clave);
    expect(ver(mezclar(cerrando, ["a", "b", "c"], clave))).toBe("a b c");
  });
});

describe("direccion entre páginas", () => {
  it("entre pestañas sigue su orden; hacia adentro va a la derecha y de regreso a la izquierda", () => {
    expect(direccion("/", "/precios")).toBe(1);
    expect(direccion("/ayuda", "/precios")).toBe(-1);
    expect(direccion("/", "/cotizacion/x")).toBe(1);
    expect(direccion("/cotizacion/x", "/")).toBe(-1);
    expect(direccion("/nueva", "/cotizacion/x")).toBe(1);
  });
});
