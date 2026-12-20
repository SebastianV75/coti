import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CASES } from "@/evals/cases";
import { checkCase } from "@/evals/check";
import { CONTEXT, noKey } from "./helpers";

/**
 * The same cases of evals/ with simulated AI: the model's response is fixed
 * (`simulated`) and what is tested deterministically is the price matching,
 * the unit conversions, the missing items and the injection controls.
 */
noKey();

const IMG = { buffer: Buffer.from("fake"), mimeType: "image/jpeg" };

describe("evals with simulated AI", () => {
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
