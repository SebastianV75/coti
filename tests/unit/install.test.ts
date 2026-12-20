import { describe, expect, it } from "vitest";
import { notificationsStatus } from "@/lib/client/notifications";
import { isIos, whichInvite } from "@/lib/client/install";

describe("when to invite to install", () => {
  const base = { installed: false, dismissed: false, hasPrompt: false, ios: false };

  it("Android with the browser prompt offers the button; iPhone, the instruction", () => {
    expect(whichInvite({ ...base, hasPrompt: true })).toBe("button");
    expect(whichInvite({ ...base, ios: true })).toBe("ios");
    expect(whichInvite(base)).toBeNull();
  });

  it("never if it is already installed or if they dismissed it", () => {
    for (const who of [{ hasPrompt: true }, { ios: true }]) {
      expect(whichInvite({ ...base, ...who, installed: true })).toBeNull();
      expect(whichInvite({ ...base, ...who, dismissed: true })).toBeNull();
    }
  });

  it("recognizes iPhone and the iPad that presents itself as a Mac", () => {
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
    expect(isIos({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", maxTouchPoints: 5 })).toBe(true);
    expect(isIos({ userAgent: mac, maxTouchPoints: 5 })).toBe(true);
    expect(isIos({ userAgent: mac, maxTouchPoints: 0 })).toBe(false);
    expect(isIos({ userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 7)", maxTouchPoints: 5 })).toBe(false);
  });
});

describe("state of the notifications on this device", () => {
  const base = { supported: true, ios: false, installed: false, permission: "default" as NotificationPermission, subscribed: false };

  it("uninstalled iPhone asks to install first, even if the browser has no push", () => {
    expect(notificationsStatus({ ...base, ios: true, supported: false })).toBe("install-first");
    expect(notificationsStatus({ ...base, ios: true, installed: true })).toBe("inactive");
  });

  it("unsupported, blocked, active and inactive", () => {
    expect(notificationsStatus({ ...base, supported: false })).toBe("unsupported");
    expect(notificationsStatus({ ...base, permission: "denied" })).toBe("blocked");
    expect(notificationsStatus({ ...base, permission: "granted", subscribed: true })).toBe("active");
    expect(notificationsStatus({ ...base, permission: "granted" })).toBe("inactive");
  });
});
