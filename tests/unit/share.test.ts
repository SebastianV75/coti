import { afterEach, describe, expect, it, vi } from "vitest";
import { share } from "@/lib/client/send";

afterEach(() => vi.unstubAllGlobals());

const withShare = (impl: () => Promise<void>) => vi.stubGlobal("navigator", { share: vi.fn(impl) });

describe("system share sheet", () => {
  it("shared when the person picks an app", async () => {
    withShare(async () => {});
    expect(await share({ text: "hola" })).toBe("shared");
  });

  it("cancelled, not an error, when the person closes the sheet", async () => {
    withShare(async () => {
      throw new DOMException("Share canceled", "AbortError");
    });
    expect(await share({ text: "hola" })).toBe("cancelled");
  });

  it("failed when the browser refuses or has no sheet, so the caller copies instead", async () => {
    withShare(async () => {
      throw new DOMException("Not allowed", "NotAllowedError");
    });
    expect(await share({ text: "hola" })).toBe("failed");
    vi.stubGlobal("navigator", {});
    expect(await share({ text: "hola" })).toBe("failed");
  });
});
