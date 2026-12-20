import { describe, expect, it } from "vitest";
import { apiError } from "@/lib/client/api-error";

const json = (body: unknown, status = 400) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("apiError", () => {
  it("returns the `error` message from the JSON body", async () => {
    expect(await apiError(json({ error: "Es una cotización de ejemplo." }, 403), "genérico")).toBe(
      "Es una cotización de ejemplo."
    );
    expect(await apiError(json({ error: "  Muchas solicitudes.  " }, 429), "genérico")).toBe("Muchas solicitudes.");
  });

  it("uses the generic notice if there is no usable message", async () => {
    expect(await apiError(json({}), "genérico")).toBe("genérico");
    expect(await apiError(json({ error: "" }), "genérico")).toBe("genérico");
    expect(await apiError(json({ error: 42 }), "genérico")).toBe("genérico");
    expect(await apiError(json(null), "genérico")).toBe("genérico");
  });

  it("uses the generic notice if the body is not JSON or is empty", async () => {
    expect(await apiError(new Response("<html>502</html>", { status: 502 }), "genérico")).toBe("genérico");
    expect(await apiError(new Response(null, { status: 500 }), "genérico")).toBe("genérico");
  });
});
