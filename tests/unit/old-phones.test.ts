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
  // Tried with the real versions: Chromium 90 (Edge 90, Opera 76), WebKit 15.0 (Safari 15) and Firefox 91.
  // Before lowering these, open Coti in that version and check dialogs, sheets and the bottom of a quote.
  const PROMISED: [string, number][] = [
    ["chrome", 90],
    ["edge", 90],
    ["firefox", 91],
    ["opera", 76],
    ["safari", 15],
  ];

  it.each(PROMISED)("%s is not promised before %i, where Coti was not verified", (name, oldest) => {
    const versions = browserslist.filter((entry) => entry.startsWith(`${name} `)).map((entry) => Number(entry.split(" ")[1]));
    expect(versions).toHaveLength(1);
    expect(versions[0]).toBeGreaterThanOrEqual(oldest);
  });

  it("only lists verified browser families", () => {
    expect(browserslist).toHaveLength(PROMISED.length);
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
  type PostCssNode = {
    type: string;
    name?: string;
    params?: string;
    selector?: string;
    prop?: string;
    value?: string;
    parent?: PostCssNode;
    walkRules: (fn: (rule: PostCssNode) => void) => void;
    walkDecls: (fn: (decl: PostCssNode) => void) => void;
  };

  async function compileCss() {
    const load = createRequire(`${process.cwd()}/postcss.config.mjs`);
    const postcss = createRequire(load.resolve("@tailwindcss/postcss"))("postcss");
    const from = `${process.cwd()}/app/globals.css`;
    const plugins = Object.entries(postcssConfig.plugins).map(([name, options]) => {
      const plugin = load(name);
      return (plugin.default ?? plugin)(options);
    });
    return postcss(plugins).process(readFileSync(from, "utf8"), { from }) as Promise<{ css: string; root: PostCssNode }>;
  }

  function supportsConditions(node: PostCssNode): string[] {
    const conds: string[] = [];
    for (let cur = node.parent; cur; cur = cur.parent) {
      if (cur.type === "atrule" && cur.name === "supports" && cur.params) conds.push(cur.params);
    }
    return conds;
  }

  // A browser that does not know `@layer` skips what is inside: the page would open without styles.
  it("leaves nothing inside @layer", async () => {
    const { css } = await compileCss();
    expect(css).toContain(".edge-perforated");
    expect(css).not.toContain("@layer");
  });

  // Sonner adds its styles to the page without layers: the reset must lose to them, or toasts have no padding or border.
  it("the reset does not beat the styles that libraries add", async () => {
    const { root } = await compileCss();
    const weight = (selector: string) => selector.split(":not(#\\#)").length - 1;
    const reset: string[] = [];
    let utility = 0;
    let base = -1;
    root.walkRules((rule) => {
      const props: string[] = [];
      rule.walkDecls((decl) => props.push(decl.prop!));
      if (props.includes("padding") && props.includes("margin") && props.includes("box-sizing")) reset.push(rule.selector!);
      if (rule.selector!.startsWith(".pb-10")) utility = weight(rule.selector!);
      if (/^h1\b/.test(rule.selector!)) base = Math.max(base, weight(rule.selector!));
    });
    expect(reset.length).toBeGreaterThan(0);
    for (const selector of reset) expect(weight(selector), selector).toBe(0);
    expect(base).toBe(0);
    expect(utility).toBeGreaterThan(0);
  });

  // Chrome < 104 ignores standalone translate/rotate/scale: dialogs, hit targets and rolling digits break without transform.
  it("provides transform fallbacks for translate, rotate and scale", async () => {
    const { root } = await compileCss();
    const needsFallback = new Set<string>();
    const hasFallback = new Set<string>();

    root.walkRules((rule) => {
      const conds = supportsConditions(rule);
      if (conds.some((c) => c.includes("animation-timeline"))) return;
      const inTransformFallback = conds.some((c) => c.includes("not (translate: 0)"));
      rule.walkDecls((decl) => {
        if (!inTransformFallback && /^(translate|rotate|scale)$/.test(decl.prop ?? "") && decl.value !== "none") {
          needsFallback.add(rule.selector!);
        }
        if (inTransformFallback && decl.prop === "transform") {
          expect(decl.value, `scale() percentage breaks in Chrome 90: ${rule.selector}`).not.toMatch(/scale\([^)]*%/);
          hasFallback.add(rule.selector!);
        }
      });
    });

    expect(needsFallback.size).toBeGreaterThan(0);
    for (const sel of needsFallback) {
      expect(hasFallback.has(sel), `missing transform fallback for ${sel}`).toBe(true);
    }
    // Critical selectors: confirmation dialog centering, hit-44 touch target, rolling amounts.
    expect([...hasFallback].some((s) => s.includes("-translate-x-1\\/2"))).toBe(true);
    expect([...hasFallback].some((s) => s.includes("-translate-y-1\\/2"))).toBe(true);
    expect([...hasFallback].some((s) => s.includes(".hit-44"))).toBe(true);
    expect([...hasFallback].some((s) => s.includes(".roll-digit"))).toBe(true);
  });

  // The enter animation sets transform and would wipe the dialog's centering transform on Chrome < 104.
  it("keeps the confirm dialog centered while it enters on browsers without translate", async () => {
    const { css } = await compileCss();
    expect(css).toMatch(/@keyframes alert-dialog-enter\s*\{[\s\S]*?translate\(-50%,\s*-50%\)/);
    expect(css).toMatch(/animation-name:\s*alert-dialog-enter/);
  });

  // Chrome < 108 and Safari < 15.4 ignore dvh/svh/lvh: tall sheets grow past the top of the screen and cannot scroll.
  it("provides vh fallbacks for dvh, svh and lvh", async () => {
    const { root } = await compileCss();
    const needsVh = new Set<string>();
    const hasVh = new Set<string>();

    root.walkRules((rule) => {
      const conds = supportsConditions(rule);
      const inVhFallback = conds.some((c) => /not \(height: 1[dsl]vh\)/.test(c));
      rule.walkDecls((decl) => {
        const key = `${rule.selector}|${decl.prop}`;
        if (!inVhFallback && /\b\d*\.?\d+[dsl]vh\b/i.test(decl.value ?? "")) {
          needsVh.add(key);
        }
        if (inVhFallback && /\b\d*\.?\d+vh\b/i.test(decl.value ?? "")) {
          hasVh.add(key);
        }
      });
    });

    expect(needsVh.size).toBeGreaterThan(0);
    for (const key of needsVh) {
      expect(hasVh.has(key), `missing vh fallback for ${key}`).toBe(true);
    }
    expect([...hasVh].some((k) => k.includes("85dvh") && k.endsWith("|max-height"))).toBe(true);
  });

  // Chrome < 105 and Safari < 15.4 ignore :has(): without a fallback the fixed action bar covers the end of the quote.
  it("reserves space for the quote action bar without :has()", async () => {
    const pageSource = readFileSync(`${process.cwd()}/app/cotizacion/[id]/page.tsx`, "utf8");
    expect(pageSource).toContain("data-action-bar");

    const { root } = await compileCss();
    let pbFallback: { selector: string; value: string } | null = null;
    let pb10Nots = 0;

    root.walkRules((rule) => {
      if (rule.selector?.includes(".pb-10")) {
        pb10Nots = (rule.selector.match(/:not\(#\\#\)/g) ?? []).length;
      }
      const conds = supportsConditions(rule);
      if (conds.some((c) => c.includes("not selector(:has(*))")) && rule.selector?.includes("[data-action-bar]")) {
        rule.walkDecls((decl) => {
          if (decl.prop === "padding-bottom") pbFallback = { selector: rule.selector!, value: decl.value! };
        });
      }
    });

    expect(pbFallback, "missing @supports not selector(:has(*)) padding-bottom fallback for quote page").not.toBeNull();
    const fallbackNots = (pbFallback!.selector.match(/:not\(#\\#\)/g) ?? []).length;
    expect(fallbackNots, "fallback must beat utility pb-10 specificity").toBeGreaterThan(pb10Nots);
  });
});
