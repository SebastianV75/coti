import { mkdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CONTEXT } from "@/tests/unit/helpers";
import { CASES } from "./cases";
import { checkCase, failures, table, type CaseResult } from "./check";

/**
 * Evals against the real Claude. Each case goes through the full runAgent (prompt, tool use,
 * prices, PDF) with the note as the transcript. At the end it prints the table of results,
 * the token usage and saves the detail in evals/results/ (ignored by git).
 */

const hasKey = Boolean(process.env.ANTHROPIC_API_KEY);
const results: CaseResult[] = [];
const raw: Record<string, unknown> = {};
const usage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, calls: 0 };
const realFetch = globalThis.fetch;

beforeAll(() => {
  // Counts tokens of each Anthropic call without touching the agent code.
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
        /* response without JSON */
      }
    }
    return res;
  };
});

afterAll(() => {
  globalThis.fetch = realFetch;
  if (!results.length) return;
  const order = new Map(CASES.map((c, i) => [c.id, i]));
  results.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  const tokens = `Tokens: ${usage.calls} calls · input ${usage.input} · output ${usage.output} · cache written ${usage.cacheWrite} · cache read ${usage.cacheRead}`;
  const report = `${table(results)}\n\n${tokens}\n\n${failures(results) || "No failures."}\n`;
  console.log(`\n${report}`);
  const dir = path.join(process.cwd(), "evals", "results");
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  writeFileSync(path.join(dir, `${stamp}.md`), report);
  writeFileSync(path.join(dir, `${stamp}.json`), JSON.stringify({ usage, results, quotes: raw }, null, 2));
});

describe.skipIf(!hasKey).concurrent("agent evals against the real Claude", () => {
  for (const c of CASES) {
    it(`${c.id}: ${c.title}`, async () => {
      const { runAgent } = await import("@/lib/agent");
      const images = c.photo ? [{ buffer: readFileSync(path.join(process.cwd(), c.photo)), mimeType: "image/jpeg" }] : [];
      const q = await runAgent({ images, note: c.note }, CONTEXT);
      raw[c.id] = { items: q.items, missing: q.missing, job: q.job, message: q.message, steps: q.steps };
      const r = checkCase(c, q);
      results.push(r);
      expect(r.checks.filter((x) => !x.ok)).toEqual([]);
    });
  }
});

describe.skipIf(hasKey)("evals without a key", () => {
  it("need ANTHROPIC_API_KEY", () => {
    console.log("Set ANTHROPIC_API_KEY to run the evals against the real Claude.");
  });
});
