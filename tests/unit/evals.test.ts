import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CASES } from "@/evals/cases";
import { checkCase } from "@/evals/check";
import { CONTEXT, noKey } from "./helpers";

/**
 * Los mismos casos de evals/ con la IA simulada: la respuesta del modelo es fija
 * (`simulado`) y se prueba de forma determinista el emparejamiento de precios,
 * las conversiones de unidades, los faltantes y los controles contra injection.
 */
noKey();

const IMG = { buffer: Buffer.from("fake"), mimeType: "image/jpeg" };

describe("evals con IA simulada", () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = "test-key";
  });
  afterEach(() => {
    vi.doUnmock("@/lib/ai");
    vi.resetModules();
  });

  for (const c of CASES) {
    it(`${c.id}: ${c.title}`, async () => {
      vi.resetModules();
      const real = await vi.importActual<typeof import("@/lib/ai")>("@/lib/ai");
      const read = real.normalizeRead({
        transcript: c.note,
        client: { name: "", phone: "", address: "" },
        missing: [],
        findings: [],
        message: "Hola, le comparto la cotización.",
        ...c.simulated,
      });
      vi.doMock("@/lib/ai", () => ({ ...real, hasAI: () => true, analyzeJob: vi.fn(async () => read) }));
      const { runAgent } = await import("@/lib/agent");
      const q = await runAgent({ images: c.photo ? [IMG] : [], note: c.note }, CONTEXT);
      const r = checkCase(c, q);
      expect(r.checks.filter((x) => !x.ok)).toEqual([]);
    });
  }
});
