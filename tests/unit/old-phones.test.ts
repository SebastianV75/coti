import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { ESLint } from "eslint";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { idempotencyKey } from "@/lib/schemas";
import postcssConfig from "@/postcss.config.mjs";
import { browserslist } from "../../package.json";

const REMOVED: [object, string][] = [
  [Crypto.prototype, "randomUUID"],
  [AbortSignal, "timeout"],
  [AbortSignal.prototype, "throwIfAborted"],
];

describe("on a phone without the newer functions", () => {
  const originals = REMOVED.map(([target, name]) => Object.getOwnPropertyDescriptor(target, name)!);
  beforeEach(async () => {
    vi.resetModules();
    for (const [target, name] of REMOVED) Reflect.deleteProperty(target, name);
    vi.stubGlobal("BigInt", undefined);
    Reflect.deleteProperty(globalThis, "BigInt");
    // Through the file that Next runs before the page: this also checks that it loads them.
    await import("@/instrumentation-client");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(crypto, "randomUUID");
    REMOVED.forEach(([target, name], i) => Object.defineProperty(target, name, originals[i]));
  });

  it("the keys are random and the server accepts them", () => {
    const keys = Array.from({ length: 500 }, () => crypto.randomUUID());
    expect(new Set(keys).size).toBe(500);
    for (const key of keys) expect(idempotencyKey(new Headers({ "Idempotency-Key": key }))).toBe(key);
  });

  it("a signal aborts when its time runs out, and only then throws", () => {
    vi.useFakeTimers();
    const signal = AbortSignal.timeout(5000);
    vi.advanceTimersByTime(4999);
    expect(() => signal.throwIfAborted()).not.toThrow();
    vi.advanceTimersByTime(1);
    expect(signal.aborted).toBe(true);
    expect(() => signal.throwIfAborted()).toThrow("aborted");
  });

  it("zod finds the BigInt it calls while loading", () => {
    expect(() => BigInt("-9223372036854775808")).not.toThrow();
  });
});

describe("the oldest browsers in browserslist", () => {
  // Tried with the real versions. Up to Chromium 70 there is no `globalThis` and no script runs. In 84 and 88 the quote
  // is never generated. 90 completes every step. Opera 76 is Chromium 90. Before lowering these, open Coti in that version.
  it.each([["chrome", 90], ["edge", 90], ["opera", 76]])("%s is not promised before %i, where Coti does not work", (name, oldest) => {
    const versions = browserslist.filter((entry) => entry.startsWith(`${name} `)).map((entry) => Number(entry.split(" ")[1]));
    expect(versions).toHaveLength(1);
    expect(versions[0]).toBeGreaterThanOrEqual(oldest);
  });
});

describe("the lint rule for old phones", () => {
  const lint = async (code: string, filePath: string) => {
    const [{ messages }] = await new ESLint().lintText(code, { filePath });
    return messages.filter((m) => m.ruleId?.startsWith("no-restricted")).length;
  };

  it("rejects what they do not have, and allows it with its replacement", async () => {
    const bad = 'export const a = "x".replaceAll("x", "y"), b = structuredClone({}), c = /(?<=a)b/;';
    expect(await lint(bad, "components/New.tsx")).toBe(3);
    expect(await lint(bad, "lib/client/new.ts")).toBe(3);
    expect(await lint(bad, "app/api/new/route.ts")).toBe(0);
    expect(await lint("export const a = (e: Element) => e.animate?.([]);\nexport const b = () => crypto.randomUUID();", "components/New.tsx")).toBe(0);
  });
});

describe("the styles on old phones", () => {
  // A browser that does not know `@layer` skips what is inside: the page would open without styles.
  it("leaves nothing inside @layer", async () => {
    const load = createRequire(import.meta.url);
    const postcss = createRequire(load.resolve("@tailwindcss/postcss"))("postcss");
    const from = `${process.cwd()}/app/globals.css`;
    const plugins = Object.entries(postcssConfig.plugins).map(([name, options]) => {
      const plugin = load(name);
      return (plugin.default ?? plugin)(options);
    });
    const { css } = await postcss(plugins).process(readFileSync(from, "utf8"), { from });
    expect(css).toContain(".edge-perforated");
    expect(css).not.toContain("@layer");
  });
});
