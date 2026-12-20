import { describe, expect, it } from "vitest";
import { notificationsStatus } from "@/lib/client/notifications";
import { isIos, whichInvite } from "@/lib/client/install";

describe("cuándo se invita a instalar", () => {
  const base = { installed: false, dismissed: false, hasPrompt: false, ios: false };

  it("Android con aviso del navegador ofrece el botón; iPhone, la instrucción", () => {
    expect(whichInvite({ ...base, hasPrompt: true })).toBe("button");
    expect(whichInvite({ ...base, ios: true })).toBe("ios");
    expect(whichInvite(base)).toBeNull();
  });

  it("nunca si ya está instalada o si la cerraron", () => {
    for (const who of [{ hasPrompt: true }, { ios: true }]) {
      expect(whichInvite({ ...base, ...who, installed: true })).toBeNull();
      expect(whichInvite({ ...base, ...who, dismissed: true })).toBeNull();
    }
  });

  it("reconoce iPhone y el iPad que se presenta como Mac", () => {
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
    expect(isIos({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", maxTouchPoints: 5 })).toBe(true);
    expect(isIos({ userAgent: mac, maxTouchPoints: 5 })).toBe(true);
    expect(isIos({ userAgent: mac, maxTouchPoints: 0 })).toBe(false);
    expect(isIos({ userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 7)", maxTouchPoints: 5 })).toBe(false);
  });
});

describe("estado de los avisos en este equipo", () => {
  const base = { supported: true, ios: false, installed: false, permission: "default" as NotificationPermission, subscribed: false };

  it("iPhone sin instalar pide instalar primero, aunque el navegador no tenga push", () => {
    expect(notificationsStatus({ ...base, ios: true, supported: false })).toBe("install-first");
    expect(notificationsStatus({ ...base, ios: true, installed: true })).toBe("inactive");
  });

  it("no soportado, bloqueado, activo e inactivo", () => {
    expect(notificationsStatus({ ...base, supported: false })).toBe("unsupported");
    expect(notificationsStatus({ ...base, permission: "denied" })).toBe("blocked");
    expect(notificationsStatus({ ...base, permission: "granted", subscribed: true })).toBe("active");
    expect(notificationsStatus({ ...base, permission: "granted" })).toBe("inactive");
  });
});
