import { describe, expect, it } from "vitest";
import { urlPublica } from "@/lib/business";

describe("urlPublica", () => {
  it("sin variables queda vacía", () => {
    expect(urlPublica({})).toBe("");
    expect(urlPublica({ COTI_URL_PUBLICA: "  " })).toBe("");
  });

  it("quita la barra final y completa https", () => {
    expect(urlPublica({ COTI_URL_PUBLICA: "https://coti.rios.mx/" })).toBe("https://coti.rios.mx");
    expect(urlPublica({ COTI_URL_PUBLICA: "coti.rios.mx" })).toBe("https://coti.rios.mx");
    expect(urlPublica({ COTI_URL_PUBLICA: "http://localhost:3000" })).toBe("http://localhost:3000");
  });
});
