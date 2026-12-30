import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const DEFAULT_FAULTS = path.resolve(import.meta.dirname, "faults.mjs");
const VITEST_CONFIG = path.resolve(import.meta.dirname, "vitest.config.mjs");
const VITEST_BIN = path.resolve(REPO_ROOT, "node_modules/vitest/vitest.mjs");
const DEFAULT_TIMEOUT_MS = 45_000;

/** Counts exact occurrences of `find` in `source` (overlapping included). */
export function countMatches(source, find) {
  if (!find) return 0;
  let count = 0;
  let pos = 0;
  while ((pos = source.indexOf(find, pos)) !== -1) {
    count++;
    pos += 1;
  }
  return count;
}

/** Applies a single exact replacement, refusing zero matches, duplicate matches, or no-ops. */
export function applyFaultText(source, fault) {
  if (fault.find === fault.replace) {
    return { ok: false, reason: "replacement is identical to find text" };
  }
  const matches = countMatches(source, fault.find);
  if (matches === 0) {
    return { ok: false, reason: `text to find appeared 0 times in ${fault.file}` };
  }
  if (matches > 1) {
    return { ok: false, reason: `text to find appeared ${matches} times in ${fault.file} (must be unique)` };
  }
  const idx = source.indexOf(fault.find);
  return {
    ok: true,
    code: source.slice(0, idx) + fault.replace + source.slice(idx + fault.find.length),
  };
}

/**
 * Classifies one Vitest run with a fault applied.
 * Tells apart a behavioral test failure ("detected") from an execution/compile/config error ("error")
 * and from all tests passing ("undetected").
 */
export function classifyFaultRun({ exitCode, timedOut, report, timeoutMs }) {
  if (timedOut) {
    return { status: "error", detail: `timed out after ${timeoutMs}ms` };
  }
  if (!report || typeof report !== "object") {
    return { status: "error", detail: `no valid JSON test report (exit ${exitCode})` };
  }

  const totalSuites = report.numTotalTestSuites ?? 0;
  const totalTests = report.numTotalTests ?? 0;
  const failedTests = report.numFailedTests ?? 0;
  const passedTests = report.numPassedTests ?? 0;
  const suiteMessages = (report.testResults ?? [])
    .filter((tr) => tr.status === "failed" && tr.message)
    .map((tr) => String(tr.message).trim().split("\n")[0]);

  if (totalTests === 0 || totalSuites === 0) {
    if (suiteMessages.length > 0) {
      return { status: "error", detail: `did not compile or load: ${suiteMessages[0]}` };
    }
    return { status: "error", detail: "no tests ran" };
  }

  if (failedTests === 0) {
    if (exitCode === 0 && passedTests > 0 && suiteMessages.length === 0) {
      return { status: "undetected", detail: `all ${passedTests} test(s) passed` };
    }
    return {
      status: "error",
      detail: suiteMessages[0] ? `suite error: ${suiteMessages[0]}` : `exited ${exitCode} with 0 failing assertions`,
    };
  }

  const failedAssertions = (report.testResults ?? [])
    .flatMap((tr) => tr.assertionResults ?? [])
    .filter((a) => a.status === "failed");

  const nonBehavioralErrors = failedAssertions.filter((a) => {
    const msgs = a.failureMessages ?? [];
    return (
      msgs.length > 0 &&
      msgs.every((m) => /^(?:(?:SyntaxError|ReferenceError):|Error: (?:Test|Hook) timed out in \d+ms\.)/.test(String(m).trim()))
    );
  });

  if (failedAssertions.length > 0 && nonBehavioralErrors.length === failedAssertions.length) {
    const firstLine = String(nonBehavioralErrors[0].failureMessages[0]).trim().split("\n")[0];
    return { status: "error", detail: `non-behavioral failure (${firstLine})` };
  }

  const first = failedAssertions[0];
  return {
    status: "detected",
    detail: first?.fullName || first?.title || `${failedTests} test(s) failed`,
  };
}

function runVitest({ cwd, testFiles, env, outJson, timeoutMs, activeChildren }) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [VITEST_BIN, "run", "--config", VITEST_CONFIG, "--bail", "1", "--reporter=json", "--outputFile", outJson, ...testFiles],
      { cwd, env, stdio: ["ignore", "pipe", "pipe"] }
    );
    activeChildren.add(child);

    let stderr = "";
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 4000) stderr += chunk.toString("utf8");
    });

    let timedOut = false;
    let killTimer = null;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      killTimer = setTimeout(() => child.kill("SIGKILL"), 2000);
    }, timeoutMs);

    child.on("close", (code) => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      activeChildren.delete(child);
      let report = null;
      if (fs.existsSync(outJson)) {
        try {
          report = JSON.parse(fs.readFileSync(outJson, "utf8"));
        } catch {
          report = null;
        }
      }
      resolve({ exitCode: code ?? -1, timedOut, report, stderr });
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      activeChildren.delete(child);
      resolve({ exitCode: -1, timedOut: false, report: null, stderr: err.message });
    });
  });
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Runs baseline tests and then all faults in parallel without touching the working copy.
 * @param {{
 *   cwd?: string,
 *   faults: Array<{ id: string, file: string, find: string, replace: string, impact: string, tests?: string[] }>,
 *   testsByFile: Record<string, string[]>,
 *   jobs?: number,
 *   timeoutMs?: number,
 *   log?: (line: string) => void,
 * }} options
 */
export async function runMutationSuite({
  cwd = REPO_ROOT,
  faults = [],
  testsByFile = {},
  jobs = Math.max(1, Math.min(4, os.availableParallelism())),
  timeoutMs = DEFAULT_TIMEOUT_MS,
  log = (line) => console.log(line),
}) {
  const startedAt = Date.now();
  if (!Array.isArray(faults) || faults.length === 0) {
    log("ERROR: fault list is empty.");
    return { ok: false, results: [], elapsedMs: Date.now() - startedAt };
  }

  const seenIds = new Set();
  for (const fault of faults) {
    if (!fault.id || seenIds.has(fault.id)) {
      log(`ERROR: duplicate or missing fault id: ${fault.id ?? "(empty)"}`);
      return { ok: false, results: [], elapsedMs: Date.now() - startedAt };
    }
    seenIds.add(fault.id);
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "coti-mutation-"));
  const activeChildren = new Set();
  const cleanup = () => {
    for (const child of activeChildren) {
      try {
        child.kill("SIGKILL");
      } catch {
        // already exited
      }
    }
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  };
  const onSignal = (sig) => {
    cleanup();
    process.exit(sig === "SIGINT" ? 130 : 143);
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  try {
    const cleanEnv = { ...process.env };
    delete cleanEnv.MUTATION_TARGET;
    delete cleanEnv.MUTATION_SOURCE_FILE;
    delete cleanEnv.MUTATION_CACHE_DIR;

    // 1. Baseline: tests covering the target files must pass without any fault.
    const baselineTests = [
      ...new Set(
        faults.flatMap((f) => {
          const list = f.tests ?? testsByFile[f.file];
          return Array.isArray(list) ? list : [];
        })
      ),
    ];
    if (baselineTests.length === 0) {
      log("ERROR: no test files configured for the listed faults.");
      return { ok: false, results: [], elapsedMs: Date.now() - startedAt };
    }

    const baselineJson = path.join(tempDir, "baseline.json");
    const baselineStart = Date.now();
    const baseline = await runVitest({
      cwd,
      testFiles: baselineTests,
      env: { ...cleanEnv, MUTATION_CACHE_DIR: path.join(tempDir, "cache-baseline"), MUTATION_WORKERS: String(jobs) },
      outJson: baselineJson,
      timeoutMs: Math.max(timeoutMs, 90_000),
      activeChildren,
    });
    const baselineMs = Date.now() - baselineStart;
    if (
      baseline.timedOut ||
      baseline.exitCode !== 0 ||
      !baseline.report ||
      (baseline.report.numTotalTests ?? 0) === 0 ||
      (baseline.report.numFailedTests ?? 0) > 0
    ) {
      log(`ERROR: baseline tests failed before applying faults (${baselineMs}ms).`);
      if (baseline.stderr) log(baseline.stderr.trim());
      return { ok: false, baselineFailed: true, results: [], elapsedMs: Date.now() - startedAt };
    }
    log(`Baseline passed: ${baseline.report.numPassedTests} tests in ${(baselineMs / 1000).toFixed(1)}s`);

    // Cache original file contents once in memory.
    const sourceCache = new Map();
    const readOriginal = (relFile) => {
      if (!sourceCache.has(relFile)) {
        const abs = path.resolve(cwd, relFile);
        sourceCache.set(relFile, fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null);
      }
      return sourceCache.get(relFile);
    };

    // 2. Run every fault in parallel using in-memory Vite load overrides.
    const results = await runPool(faults, jobs, async (fault, index) => {
      const faultStart = Date.now();
      const testFiles = fault.tests ?? testsByFile[fault.file];
      if (!Array.isArray(testFiles) || testFiles.length === 0) {
        return { fault, status: "error", detail: `no unit tests configured for ${fault.file}`, ms: Date.now() - faultStart };
      }

      const original = readOriginal(fault.file);
      if (original === null) {
        return { fault, status: "error", detail: `target file not found: ${fault.file}`, ms: Date.now() - faultStart };
      }

      const applied = applyFaultText(original, fault);
      if (!applied.ok) {
        return { fault, status: "error", detail: applied.reason, ms: Date.now() - faultStart };
      }

      const safeId = fault.id.replace(/[^a-zA-Z0-9_-]/g, "_");
      const srcFile = path.join(tempDir, `${index}-${safeId}.ts`);
      const workerCache = path.join(tempDir, `cache-${index}`);
      fs.writeFileSync(srcFile, applied.code, "utf8");

      let verdict = { status: "error", detail: "no tests ran" };
      for (let t = 0; t < testFiles.length; t++) {
        const outJson = path.join(tempDir, `${index}-${safeId}-${t}.json`);
        const run = await runVitest({
          cwd,
          testFiles: [testFiles[t]],
          env: {
            ...cleanEnv,
            MUTATION_TARGET: path.resolve(cwd, fault.file),
            MUTATION_SOURCE_FILE: srcFile,
            MUTATION_CACHE_DIR: workerCache,
          },
          outJson,
          timeoutMs,
          activeChildren,
        });
        verdict = classifyFaultRun({ ...run, timeoutMs });
        if (verdict.status !== "undetected") break;
      }
      return { fault, ...verdict, ms: Date.now() - faultStart };
    });

    const detected = results.filter((r) => r.status === "detected");
    const undetected = results.filter((r) => r.status === "undetected");
    const errors = results.filter((r) => r.status === "error");
    const elapsedMs = Date.now() - startedAt;

    for (const r of undetected) {
      log(`UNDETECTED [${r.fault.id}] ${r.fault.file}: ${r.fault.impact} (${r.detail})`);
    }
    for (const r of errors) {
      log(`ERROR      [${r.fault.id}] ${r.fault.file}: ${r.detail}`);
    }

    log(
      `Summary: ${detected.length}/${results.length} detected, ${undetected.length} undetected, ${errors.length} errors in ${(elapsedMs / 1000).toFixed(1)}s (jobs=${jobs})`
    );
    return { ok: undetected.length === 0 && errors.length === 0, results, elapsedMs };
  } finally {
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
    cleanup();
  }
}

function parseArgs(argv) {
  const opts = { faultsPath: DEFAULT_FAULTS, jobs: undefined, timeoutMs: DEFAULT_TIMEOUT_MS, only: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--faults") {
      opts.faultsPath = path.resolve(argv[++i] ?? "");
    } else if (arg === "--jobs") {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value < 1) throw new Error("--jobs must be a positive integer");
      opts.jobs = value;
    } else if (arg === "--timeout") {
      const value = Number(argv[++i]);
      if (!Number.isFinite(value) || value < 1) throw new Error("--timeout must be a positive number of milliseconds");
      opts.timeoutMs = value;
    } else if (arg === "--only") {
      opts.only = new Set((argv[++i] ?? "").split(",").filter(Boolean));
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return opts;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      console.log(
        "Usage: node scripts/mutation/run.mjs [--faults <path>] [--jobs <n>] [--timeout <ms>] [--only <id1,id2>]\n" +
          "Injects money and quantity faults in memory (never edits lib/) and verifies unit tests catch every one."
      );
      process.exit(0);
    }
    const mod = await import(pathToFileURL(opts.faultsPath).href);
    const faults = opts.only ? mod.FAULTS.filter((f) => opts.only.has(f.id)) : mod.FAULTS;
    const result = await runMutationSuite({
      faults,
      testsByFile: mod.TESTS_BY_FILE,
      ...(opts.jobs ? { jobs: opts.jobs } : {}),
      timeoutMs: opts.timeoutMs,
    });
    process.exit(result.ok ? 0 : 1);
  } catch (err) {
    console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
