import { describe, expect, it } from "vitest";
import { DEFAULT_BUSINESS, getBusiness } from "@/lib/business";

describe("getBusiness", () => {
  it("sin variables de entorno devuelve los valores por defecto", () => {
    expect(getBusiness({})).toEqual(DEFAULT_BUSINESS);
  });

  it("las variables COTI_* sobrescriben cada campo", () => {
    const b = getBusiness({
      COTI_NEGOCIO_NOMBRE: "Pinturas Ríos",
      COTI_NEGOCIO_RESPONSABLE: "Ana Ríos",
      COTI_NEGOCIO_TELEFONO: "55 1234 5678",
      COTI_NEGOCIO_CIUDAD: "Zapopan, Jalisco",
      COTI_NEGOCIO_RFC: "RIOA800101AB1",
      COTI_NEGOCIO_CORREO: "ana@rios.mx",
      COTI_VIGENCIA_DIAS: "30",
      COTI_CONDICIONES_PAGO: "100% al iniciar",
      COTI_GARANTIA: "6 meses",
      COTI_URL_PUBLICA: "https://coti.rios.mx/",
    });
    expect(b).toMatchObject({
      nombre: "Pinturas Ríos",
      responsable: "Ana Ríos",
      telefono: "55 1234 5678",
      ciudad: "Zapopan, Jalisco",
      rfc: "RIOA800101AB1",
      correo: "ana@rios.mx",
      vigenciaDias: 30,
      condicionesPago: "100% al iniciar",
      garantia: "6 meses",
      urlPublica: "https://coti.rios.mx",
    });
  });

  it("ignora valores vacíos o una vigencia inválida", () => {
    for (const dias of ["", "0", "-3", "abc", "400", "2.5"]) {
      expect(getBusiness({ COTI_NEGOCIO_NOMBRE: "  ", COTI_VIGENCIA_DIAS: dias }).vigenciaDias).toBe(15);
    }
    expect(getBusiness({ COTI_NEGOCIO_NOMBRE: "  " }).nombre).toBe(DEFAULT_BUSINESS.nombre);
  });

  it("toma el dominio de Railway como URL pública si no se define otra", () => {
    expect(getBusiness({ RAILWAY_PUBLIC_DOMAIN: "coti.up.railway.app" }).urlPublica).toBe("https://coti.up.railway.app");
    expect(getBusiness({ RAILWAY_PUBLIC_DOMAIN: "x.up.railway.app", COTI_URL_PUBLICA: "https://mi.dominio.mx" }).urlPublica).toBe("https://mi.dominio.mx");
  });
});
