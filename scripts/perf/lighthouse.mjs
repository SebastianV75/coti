// Mobile Lighthouse (default throttling) on each page. Summary as a table.
// Usage: node scripts/perf/lighthouse.mjs <baseUrl> <quoteId>
// Needs Chromium (CHROME_PATH, /usr/bin/chromium by default) and `lighthouse` (pnpm dlx downloads it).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const base = process.argv[2] ?? "http://localhost:3204";
const id = process.argv[3] ?? "perf-0";
const pages = ["/", "/nueva", `/cotizacion/${id}`, `/pagar/${id}`, "/precios"];
const out = mkdtempSync(path.join(os.tmpdir(), "coti-lh-"));
const env = { ...process.env, CHROME_PATH: process.env.CHROME_PATH ?? "/usr/bin/chromium" };

console.log("| Page | Perf | LCP (s) | TBT (ms) | CLS | Weight (KB) | Requests |");
console.log("|---|---|---|---|---|---|---|");
for (const p of pages) {
  const file = path.join(out, `lh${p.replace(/\W+/g, "_")}.json`);
  execFileSync(
    "pnpm",
    [
      "dlx", "lighthouse", base + p,
      "--output=json", `--output-path=${file}`, "--quiet",
      "--only-categories=performance",
      "--chrome-flags=--headless=new --no-sandbox",
    ],
    { env, stdio: ["ignore", "ignore", "inherit"] }
  );
  const r = JSON.parse(readFileSync(file, "utf8"));
  const a = r.audits;
  const net = a["network-requests"].details.items;
  console.log(
    `| ${p} | ${Math.round(r.categories.performance.score * 100)} | ${(a["largest-contentful-paint"].numericValue / 1000).toFixed(1)} | ${Math.round(a["total-blocking-time"].numericValue)} | ${a["cumulative-layout-shift"].numericValue.toFixed(3)} | ${Math.round(a["total-byte-weight"].numericValue / 1024)} | ${net.length} |`
  );
}
