import { describe, expect, it } from "vitest";
import { estadoAvisos } from "@/lib/client/avisos";
import { esIos, queInvitacion } from "@/lib/client/instalacion";

describe("cuándo se invita a instalar", () => {
  const base = { instalada: false, descartada: false, hayPrompt: false, ios: false };

  it("Android con aviso del navegador ofrece el botón; iPhone, la instrucción", () => {
    expect(queInvitacion({ ...base, hayPrompt: true })).toBe("boton");
    expect(queInvitacion({ ...base, ios: true })).toBe("ios");
    expect(queInvitacion(base)).toBeNull();
  });

  it("nunca si ya está instalada o si la cerraron", () => {
    for (const quien of [{ hayPrompt: true }, { ios: true }]) {
      expect(queInvitacion({ ...base, ...quien, instalada: true })).toBeNull();
      expect(queInvitacion({ ...base, ...quien, descartada: true })).toBeNull();
    }
  });

  it("reconoce iPhone y el iPad que se presenta como Mac", () => {
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
    expect(esIos({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", maxTouchPoints: 5 })).toBe(true);
    expect(esIos({ userAgent: mac, maxTouchPoints: 5 })).toBe(true);
    expect(esIos({ userAgent: mac, maxTouchPoints: 0 })).toBe(false);
    expect(esIos({ userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 7)", maxTouchPoints: 5 })).toBe(false);
  });
});

describe("estado de los avisos en este equipo", () => {
  const base = { soportado: true, ios: false, instalada: false, permiso: "default" as NotificationPermission, suscrito: false };

  it("iPhone sin instalar pide instalar primero, aunque el navegador no tenga push", () => {
    expect(estadoAvisos({ ...base, ios: true, soportado: false })).toBe("instalar-primero");
    expect(estadoAvisos({ ...base, ios: true, instalada: true })).toBe("inactivo");
  });

  it("no soportado, bloqueado, activo e inactivo", () => {
    expect(estadoAvisos({ ...base, soportado: false })).toBe("no-soportado");
    expect(estadoAvisos({ ...base, permiso: "denied" })).toBe("bloqueado");
    expect(estadoAvisos({ ...base, permiso: "granted", suscrito: true })).toBe("activo");
    expect(estadoAvisos({ ...base, permiso: "granted" })).toBe("inactivo");
  });
});
