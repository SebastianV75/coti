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

  it("toma el dominio de Railway si no se define otra", () => {
    expect(urlPublica({ RAILWAY_PUBLIC_DOMAIN: "coti.up.railway.app" })).toBe("https://coti.up.railway.app");
    expect(urlPublica({ RAILWAY_PUBLIC_DOMAIN: "x.up.railway.app", COTI_URL_PUBLICA: "https://mi.dominio.mx" })).toBe("https://mi.dominio.mx");
  });
});
