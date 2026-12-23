import { describe, expect, it } from "vitest";
import { CODE_QUOTAS, canSendAnotherCode, canonicalEmail } from "@/lib/access";
import { setupDb } from "./helpers";

setupDb();

describe("access code quotas", () => {
  it("the quota key is the inbox: without +tag and, on Gmail, without dots", () => {
    expect(canonicalEmail("v.ic.tima+promo@gmail.com")).toBe("victima@gmail.com");
    expect(canonicalEmail("victima@googlemail.com")).toBe("victima@gmail.com");
    expect(canonicalEmail("nombre.apellido+x@ejemplo.mx")).toBe("nombre.apellido@ejemplo.mx");
  });

  it("there is a global cap on codes sent across the whole app", async () => {
    for (let i = 0; i < CODE_QUOTAS.global; i++) {
      expect((await canSendAnotherCode(`persona${i}@ejemplo.mx`, `10.0.${i >> 8}.${i & 255}`)).ok).toBe(true);
    }
    const r = await canSendAnotherCode("otra@ejemplo.mx", "10.9.9.9");
    expect(r.ok).toBe(false);
    expect(r.retryAfter).toBeGreaterThan(0);
  });
});
