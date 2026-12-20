import { describe, expect, it } from "vitest";
import { direction, mix } from "@/lib/client/motion";

describe("mix from AnimatedList", () => {
  const key = (s: string) => s;
  const initial = ["a", "b", "c"].map((item) => ({ key: item, item, isNew: false, leaving: false }));
  const viewIt = (vs: ReturnType<typeof mix<string>>) => vs.map((v) => v.key + (v.leaving ? "-" : "") + (v.isNew ? "+" : "")).join(" ");

  it("the removed row stays in place while it closes", () => {
    expect(viewIt(mix(initial, ["a", "c"], key))).toBe("a b- c");
    expect(viewIt(mix(initial, ["b", "c"], key))).toBe("a- b c");
    expect(viewIt(mix(initial, [], key))).toBe("a- b- c-");
  });

  it("marks as new only the ones added afterwards", () => {
    expect(viewIt(mix(initial, ["a", "b", "c", "d"], key))).toBe("a b c d+");
  });

  it("a row that comes back before closing stops leaving", () => {
    const isClosing = mix(initial, ["a", "c"], key);
    expect(viewIt(mix(isClosing, ["a", "b", "c"], key))).toBe("a b c");
  });
});

describe("direction between pages", () => {
  it("between tabs it follows their order; going deeper goes right and coming back goes left", () => {
    expect(direction("/", "/precios")).toBe(1);
    expect(direction("/ayuda", "/precios")).toBe(-1);
    expect(direction("/", "/cotizacion/x")).toBe(1);
    expect(direction("/cotizacion/x", "/")).toBe(-1);
    expect(direction("/nueva", "/cotizacion/x")).toBe(1);
  });
});
