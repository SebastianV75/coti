import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FAULTS, TESTS_BY_FILE } from "../../scripts/mutation/faults.mjs";
import { applyFaultText, classifyFaultRun, countMatches, runMutationSuite } from "../../scripts/mutation/run.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const NEEDED_SCRIPT = path.resolve(REPO_ROOT, ".github/scripts/mutation-needed.mjs");
const gitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
};

describe("fault list integrity", () => {
  it("every listed fault has a unique id, an impact note, covering tests, and a unique match in its target file", () => {
    const ids = new Set<string>();
    for (const fault of FAULTS) {
      expect(fault.id).toBeTruthy();
      expect(ids.has(fault.id), `duplicate fault id: ${fault.id}`).toBe(false);
      ids.add(fault.id);
      expect(fault.impact.trim().length, fault.id).toBeGreaterThan(10);
      expect(TESTS_BY_FILE[fault.file as keyof typeof TESTS_BY_FILE]?.length, fault.file).toBeGreaterThan(0);
      const source = readFileSync(path.resolve(REPO_ROOT, fault.file), "utf8");
      expect(countMatches(source, fault.find), `${fault.id} in ${fault.file}`).toBe(1);
      expect(fault.find, fault.id).not.toBe(fault.replace);
    }
  });
});

describe("applyFaultText", () => {
  it("rejects zero matches, repeated matches, and no-op replacements", () => {
    const src = "const a = round2(x);\nconst b = round2(y);\n";
    expect(applyFaultText(src, { file: "lib/x.ts", find: "not here", replace: "z" })).toEqual({
      ok: false,
      reason: "text to find appeared 0 times in lib/x.ts",
    });
    expect(applyFaultText(src, { file: "lib/x.ts", find: "round2(", replace: "(" })).toEqual({
      ok: false,
      reason: "text to find appeared 2 times in lib/x.ts (must be unique)",
    });
    expect(applyFaultText(src, { file: "lib/x.ts", find: "const a", replace: "const a" })).toEqual({
      ok: false,
      reason: "replacement is identical to find text",
    });
  });

  it("replaces literally without interpreting $ patterns", () => {
    const src = 'const msg = `total $${MAX}`;';
    const r = applyFaultText(src, { file: "lib/x.ts", find: "`total $${MAX}`", replace: "`max $$& ${MAX}`" });
    expect(r).toEqual({ ok: true, code: "const msg = `max $$& ${MAX}`;" });
  });
});

describe("classifyFaultRun", () => {
  it("treats timeout, missing report, zero tests, compile failure, and ReferenceError as errors, not detected", () => {
    expect(classifyFaultRun({ exitCode: -1, timedOut: true, report: null, timeoutMs: 5000 }).status).toBe("error");
    expect(classifyFaultRun({ exitCode: 1, timedOut: false, report: null, timeoutMs: 5000 }).status).toBe("error");
    expect(
      classifyFaultRun({
        exitCode: 1,
        timedOut: false,
        timeoutMs: 5000,
        report: { numTotalTestSuites: 0, numTotalTests: 0, numPassedTests: 0, numFailedTests: 0, testResults: [] },
      }).status
    ).toBe("error");
    expect(
      classifyFaultRun({
        exitCode: 1,
        timedOut: false,
        timeoutMs: 5000,
        report: {
          numTotalTestSuites: 1,
          numTotalTests: 0,
          numPassedTests: 0,
          numFailedTests: 0,
          testResults: [{ status: "failed", message: "Transform failed with 1 error", assertionResults: [] }],
        },
      }).status
    ).toBe("error");
    expect(
      classifyFaultRun({
        exitCode: 1,
        timedOut: false,
        timeoutMs: 5000,
        report: {
          numTotalTestSuites: 1,
          numTotalTests: 5,
          numPassedTests: 4,
          numFailedTests: 1,
          testResults: [
            {
              status: "failed",
              message: "",
              assertionResults: [{ status: "failed", title: "x", failureMessages: ["ReferenceError: bad is not defined"] }],
            },
          ],
        },
      }).status
    ).toBe("error");
    for (const msg of ["Error: Test timed out in 15000ms.", "Error: Hook timed out in 10000ms."]) {
      expect(
        classifyFaultRun({
          exitCode: 1,
          timedOut: false,
          timeoutMs: 45000,
          report: {
            numTotalTestSuites: 1,
            numTotalTests: 5,
            numPassedTests: 4,
            numFailedTests: 1,
            testResults: [{ status: "failed", message: "", assertionResults: [{ status: "failed", title: "slow", failureMessages: [msg] }] }],
          },
        }).status,
        msg
      ).toBe("error");
    }
  });

  it("distinguishes detected assertion and Error failures from undetected passing runs", () => {
    expect(
      classifyFaultRun({
        exitCode: 1,
        timedOut: false,
        timeoutMs: 5000,
        report: {
          numTotalTestSuites: 1,
          numTotalTests: 5,
          numPassedTests: 4,
          numFailedTests: 1,
          testResults: [
            {
              status: "failed",
              message: "",
              assertionResults: [{ status: "failed", fullName: "adds up", failureMessages: ["AssertionError: expected 2 to be 1"] }],
            },
          ],
        },
      })
    ).toEqual({ status: "detected", detail: "adds up" });

    expect(
      classifyFaultRun({
        exitCode: 1,
        timedOut: false,
        timeoutMs: 5000,
        report: {
          numTotalTestSuites: 1,
          numTotalTests: 5,
          numPassedTests: 4,
          numFailedTests: 1,
          testResults: [
            {
              status: "failed",
              message: "",
              assertionResults: [{ status: "failed", fullName: "discount invariant", failureMessages: ["Error: does not add up: {}"] }],
            },
          ],
        },
      })
    ).toEqual({ status: "detected", detail: "discount invariant" });

    expect(
      classifyFaultRun({
        exitCode: 0,
        timedOut: false,
        timeoutMs: 5000,
        report: { numTotalTestSuites: 1, numTotalTests: 5, numPassedTests: 5, numFailedTests: 0, testResults: [] },
      }).status
    ).toBe("undetected");
  });
});

describe("runMutationSuite end-to-end rules", () => {
  const pricingTests = { "lib/pricing.ts": ["tests/unit/pricing.test.ts"] };
  const silent = () => {};

  it("reports undetected faults, missing text, repeated text, compile errors, reference errors, and timeouts as failures without touching lib/", async () => {
    const before = readFileSync(path.resolve(REPO_ROOT, "lib/pricing.ts"), "utf8");
    const logs: string[] = [];

    const result = await runMutationSuite({
      cwd: REPO_ROOT,
      testsByFile: pricingTests,
      jobs: 2,
      log: (line: string) => logs.push(line),
      faults: [
        {
          id: "detected-cm",
          file: "lib/pricing.ts",
          find: 'if (given === "cm" && target === "ml") return 0.01;',
          replace: 'if (given === "cm" && target === "ml") return 0.5;',
          impact: "cm converts wrong.",
        },
        {
          id: "undetected-comment",
          file: "lib/pricing.ts",
          find: "/** Id the AI uses for what the job needs but is not in the catalog. */",
          replace: "/** Changed comment only. */",
          impact: "No-op comment fault must be reported as undetected.",
        },
        {
          id: "missing-text",
          file: "lib/pricing.ts",
          find: "TEXT_THAT_DOES_NOT_EXIST_ANYWHERE",
          replace: "x",
          impact: "Missing text must error.",
        },
        {
          id: "repeated-text",
          file: "lib/pricing.ts",
          find: "round2(",
          replace: "(",
          impact: "Repeated text must error.",
        },
        {
          id: "compile-error",
          file: "lib/pricing.ts",
          find: 'if (given === "cm" && target === "ml") return 0.01;',
          replace: 'if (given === "cm" && target === "ml") return (((;',
          impact: "Syntax error must not count as detected.",
        },
        {
          id: "reference-error",
          file: "lib/pricing.ts",
          find: 'if (given === "cm" && target === "ml") return 0.01;',
          replace: 'if (given === "cm" && target === "ml") return nonexistentSymbol;',
          impact: "ReferenceError must not count as detected.",
        },
      ],
    });

    expect(result.ok).toBe(false);
    const byId = Object.fromEntries(result.results.map((r: { fault: { id: string }; status: string }) => [r.fault.id, r.status]));
    expect(byId).toEqual({
      "detected-cm": "detected",
      "undetected-comment": "undetected",
      "missing-text": "error",
      "repeated-text": "error",
      "compile-error": "error",
      "reference-error": "error",
    });
    expect(logs.some((l) => l.includes("UNDETECTED [undetected-comment]") && l.includes("No-op comment fault"))).toBe(true);
    expect(readFileSync(path.resolve(REPO_ROOT, "lib/pricing.ts"), "utf8")).toBe(before);
  }, 30_000);

  it("does not count a run with no tests found as detected, and isolates concurrent runs on the same file", async () => {
    const noTests = await runMutationSuite({
      cwd: REPO_ROOT,
      testsByFile: { "lib/pricing.ts": ["tests/unit/pricing.test.ts"] },
      jobs: 1,
      log: silent,
      faults: [
        {
          id: "missing-test-file",
          file: "lib/pricing.ts",
          find: 'if (given === "cm" && target === "ml") return 0.01;',
          replace: 'if (given === "cm" && target === "ml") return 0.5;',
          impact: "Should fail when no tests run.",
          tests: ["tests/unit/this-test-file-does-not-exist.test.ts"],
        },
      ],
    });
    expect(noTests.ok).toBe(false);

    const [passRun, failRun] = await Promise.all([
      runMutationSuite({
        cwd: REPO_ROOT,
        testsByFile: pricingTests,
        jobs: 1,
        log: silent,
        faults: [
          {
            id: "concurrent-detected",
            file: "lib/pricing.ts",
            find: 'if (given === "cm" && target === "ml") return 0.01;',
            replace: 'if (given === "cm" && target === "ml") return 0.5;',
            impact: "Detected in parallel run A.",
          },
        ],
      }),
      runMutationSuite({
        cwd: REPO_ROOT,
        testsByFile: pricingTests,
        jobs: 1,
        log: silent,
        faults: [
          {
            id: "concurrent-undetected",
            file: "lib/pricing.ts",
            find: "/** Id the AI uses for what the job needs but is not in the catalog. */",
            replace: "/** Parallel run B comment. */",
            impact: "Undetected in parallel run B.",
          },
        ],
      }),
    ]);

    expect(passRun.ok).toBe(true);
    expect(failRun.ok).toBe(false);
    expect(failRun.results[0].status).toBe("undetected");
  }, 30_000);

  it("treats a real timeout as an error, not as a detected fault", async () => {
    const timedOut = await runMutationSuite({
      cwd: REPO_ROOT,
      testsByFile: pricingTests,
      jobs: 1,
      timeoutMs: 1,
      log: silent,
      faults: [
        {
          id: "forced-timeout",
          file: "lib/pricing.ts",
          find: 'if (given === "cm" && target === "ml") return 0.01;',
          replace: 'if (given === "cm" && target === "ml") return 0.5;',
          impact: "Must error on timeout, never count as detected.",
        },
      ],
    });
    expect(timedOut.ok).toBe(false);
    expect(timedOut.results[0].status).toBe("error");
    expect(timedOut.results[0].detail).toContain("timed out");
  }, 30_000);
});

describe("mutation-needed", () => {
  let repo = "";
  afterEach(() => {
    if (repo) rmSync(repo, { recursive: true, force: true });
    repo = "";
  });

  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, env: gitEnv, stdio: "pipe" });

  function write(...files: string[]) {
    for (const file of files) {
      mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
      writeFileSync(path.join(repo, file), `${file}\n`);
    }
  }

  function commit(message: string) {
    git("add", "-A");
    git("commit", "--allow-empty", "-m", message);
  }

  function pullRequest(change: () => void) {
    repo = mkdtempSync(path.join(tmpdir(), "mutation-needed-"));
    git("init", "-b", "dev");
    write("lib/pricing.ts", "lib/format.ts", "docs/ci.md", "app/page.tsx");
    commit("base");
    git("switch", "-c", "pr");
    change();
    commit("pr");
    git("switch", "dev");
    write("lib/deposit.ts");
    commit("dev moved with a watched file");
    git("merge", "--no-ff", "-m", "merge", "pr");
  }

  const decide = () => spawnSync("node", [NEEDED_SCRIPT], { cwd: repo, env: gitEnv, encoding: "utf8" }).stdout.trim();

  it.each([
    ["unrelated docs and app code", ["README.md", "docs/ci.md", "app/page.tsx", "lib/client/unsaved.ts"], "needed=false"],
    ["a money domain file", ["lib/pricing.ts"], "needed=true"],
    ["another money domain file", ["lib/extras.ts"], "needed=true"],
    ["a covering unit test", ["tests/unit/discount.test.ts"], "needed=true"],
    ["the mutation script", ["scripts/mutation/run.mjs"], "needed=true"],
    ["the fault list", ["scripts/mutation/faults.mjs"], "needed=true"],
    ["the CI workflow", [".github/workflows/ci.yml"], "needed=true"],
    ["the scope script", [".github/scripts/mutation-needed.mjs"], "needed=true"],
    ["package.json manifest", ["package.json"], "needed=true"],
    ["human product numbers", ["human/numeros.ts"], "needed=true"],
  ])("%s", (_, files, expected) => {
    pullRequest(() => write(...files));
    expect(decide()).toBe(expected);
  });

  it("counts the old path of a watched file moved elsewhere", () => {
    pullRequest(() => git("mv", "lib/pricing.ts", "docs/pricing.ts"));
    expect(decide()).toBe("needed=true");
  });

  it("runs when the diff is empty", () => {
    pullRequest(() => {});
    expect(decide()).toBe("needed=true");
  });

  it("runs when the changed files cannot be read (not a merge commit)", () => {
    repo = mkdtempSync(path.join(tmpdir(), "mutation-needed-"));
    git("init", "-b", "dev");
    write("lib/pricing.ts");
    commit("first");
    write("docs/ci.md");
    commit("second");
    expect(decide()).toBe("needed=true");
  });
});
