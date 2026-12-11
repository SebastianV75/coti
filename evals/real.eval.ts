import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CASES } from "./cases";
import { checkCase, failures, table, type CaseResult } from "./check";

/**
 * Evals contra Claude real. Cada caso pasa por runAgent completo (prompt, tool use,
 * precios, PDF) con la nota como transcripción. Al final imprime la tabla de aciertos,
 * el consumo de tokens y guarda el detalle en evals/resultados/ (ignorado por git).
 */

const hasKey = Boolean(process.env.ANTHROPIC_API_KEY);
const results: CaseResult[] = [];
const raw: Record<string, unknown> = {};
const usage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, calls: 0 };
let dataDir = "";
const realFetch = globalThis.fetch;

beforeAll(() => {
  dataDir = mkdtempSync(path.join(os.tmpdir(), "coti-eval-"));
  process.env.COTI_DATA_DIR = dataDir;
  // Cuenta tokens de cada llamada a Anthropic sin tocar el código del agente.
  globalThis.fetch = async (...args: Parameters<typeof fetch>) => {
    const res = await realFetch(...args);
    if (String(args[0]).includes("api.anthropic.com")) {
      try {
        const body = (await res.clone().json()) as { usage?: Record<string, number>; content?: unknown };
        usage.calls++;
        usage.input += body.usage?.input_tokens ?? 0;
        usage.output += body.usage?.output_tokens ?? 0;
        usage.cacheWrite += body.usage?.cache_creation_input_tokens ?? 0;
        usage.cacheRead += body.usage?.cache_read_input_tokens ?? 0;
      } catch {
        /* respuesta sin JSON */
      }
    }
    return res;
  };
});

afterAll(() => {
  globalThis.fetch = realFetch;
  if (dataDir) rmSync(dataDir, { recursive: true, force: true });
  if (!results.length) return;
  const order = new Map(CASES.map((c, i) => [c.id, i]));
  results.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  const tokens = `Tokens: ${usage.calls} llamadas · entrada ${usage.input} · salida ${usage.output} · cache escrito ${usage.cacheWrite} · cache leído ${usage.cacheRead}`;
  const report = `${table(results)}\n\n${tokens}\n\n${failures(results) || "Sin fallas."}\n`;
  console.log(`\n${report}`);
  const dir = path.join(process.cwd(), "evals", "resultados");
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  writeFileSync(path.join(dir, `${stamp}.md`), report);
  writeFileSync(path.join(dir, `${stamp}.json`), JSON.stringify({ usage, results, quotes: raw }, null, 2));
});

describe.skipIf(!hasKey).concurrent("evals del agente contra Claude real", () => {
  for (const c of CASES) {
    it(`${c.id}: ${c.titulo}`, async () => {
      const { runAgent } = await import("@/lib/agent");
      const images = c.foto ? [{ buffer: readFileSync(path.join(process.cwd(), c.foto)), mimeType: "image/jpeg" }] : [];
      const q = await runAgent({ images, note: c.nota });
      raw[c.id] = { items: q.items, faltantes: q.faltantes, trabajo: q.trabajo, mensaje: q.mensaje, steps: q.steps };
      const r = checkCase(c, q);
      results.push(r);
      expect(r.checks.filter((x) => !x.ok)).toEqual([]);
    });
  }
});

describe.skipIf(hasKey)("evals sin llave", () => {
  it("necesitan ANTHROPIC_API_KEY", () => {
    console.log("Define ANTHROPIC_API_KEY para correr los evals contra Claude real.");
  });
});
