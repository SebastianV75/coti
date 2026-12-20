import { describe, expect, it } from "vitest";
import { publicUrl } from "@/lib/business";

describe("urlPublica", () => {
  it("without variables it is empty", () => {
    expect(publicUrl({})).toBe("");
    expect(publicUrl({ COTI_URL_PUBLICA: "  " })).toBe("");
  });

  it("removes the trailing slash and adds https", () => {
    expect(publicUrl({ COTI_URL_PUBLICA: "https://coti.rios.mx/" })).toBe("https://coti.rios.mx");
    expect(publicUrl({ COTI_URL_PUBLICA: "coti.rios.mx" })).toBe("https://coti.rios.mx");
    expect(publicUrl({ COTI_URL_PUBLICA: "http://localhost:3000" })).toBe("http://localhost:3000");
  });
});
