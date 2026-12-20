import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiError } from "@/lib/errors";
import { request, setupDb } from "./helpers";

setupDb();

const runAgent = vi.fn();
vi.mock("@/lib/agent", () => ({ runAgent: (...a: unknown[]) => runAgent(...a) }));

beforeEach(() => {
  runAgent.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

async function postNote() {
  const { POST } = await import("@/app/api/quotes/route");
  const form = new FormData();
  form.append("note", "pintar");
  return POST(request("/api/quotes", { method: "POST", body: form }));
}

describe("errores del agente en POST /api/quotes", () => {
  it("una falla de la IA llega como 500 con su mensaje útil (Cloudflare reemplaza el cuerpo de un 502)", async () => {
    runAgent.mockRejectedValue(new AiError("La IA está saturada en este momento.", 502));
    const res = await postNote();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "La IA está saturada en este momento." });
  });

  it("un timeout también llega como 500 con su mensaje", async () => {
    runAgent.mockRejectedValue(new AiError("La IA tardó demasiado.", 504));
    const res = await postNote();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "La IA tardó demasiado." });
  });

  it("un error inesperado es 500 con mensaje genérico, sin stack ni detalles", async () => {
    runAgent.mockRejectedValue(new Error("ENOENT: /home/sebas/secreto/archivo.json\n    at foo (bar.ts:1:1)"));
    const res = await postNote();
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["error"]);
    expect(body.error).not.toMatch(/sebas|ENOENT|at foo/);
  });

  it("no se guarda nada si el agente falla", async () => {
    runAgent.mockRejectedValue(new AiError("falló", 502));
    await postNote();
    const { GET } = await import("@/app/api/quotes/route");
    expect((await (await GET(request("/api/quotes"))).json()).quotes).toHaveLength(0);
  });
});
