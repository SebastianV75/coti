// Measures what the person feels on a phone (Pixel 7, 300 ms of latency, 1.6 Mb/s): JS on a first
// visit, and from tap to page ready, with the page prefetched and without it.
//
// 1. Server, mail receiver and account with data: steps 1 to 4 of scripts/perf/backend-bench.mjs.
// 2. node scripts/perf/navigation.mjs http://localhost:3311 [another base to compare, in alternating rounds]
//
// It reuses the session backend-bench.mjs saves. Sessions are per host, so two builds on two ports of
// localhost with the same BETTER_AUTH_SECRET and database share it. REPS (5) is the number of rounds.
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, devices } from "@playwright/test";

const bases = process.argv.slice(2);
if (!bases.length) bases.push("http://localhost:3311");
const REPS = Number(process.env.REPS ?? 5);
const cookies = readFileSync(path.join(os.tmpdir(), "coti-perf-session.txt"), "utf8")
  .split("; ")
  .map((c) => ({ name: c.slice(0, c.indexOf("=")), value: c.slice(c.indexOf("=") + 1), domain: "localhost", path: "/" }));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const browser = await chromium.launch();

async function open(base, url, { saveData = false } = {}) {
  const context = await browser.newContext({ ...devices["Pixel 7"], locale: "es-MX" });
  await context.addCookies(cookies);
  // Data saver: the app prefetches nothing, as when the tap beats the prefetch.
  if (saveData) await context.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
  const page = await context.newPage();
  const net = await context.newCDPSession(page);
  await net.send("Network.enable");
  await net.send("Network.emulateNetworkConditions", { offline: false, latency: 300, downloadThroughput: 200_000, uploadThroughput: 93_750 });
  const seen = { js: 0, rsc: [] };
  const scripts = new Set();
  net.on("Network.responseReceived", (e) => e.type === "Script" && scripts.add(e.requestId));
  net.on("Network.loadingFinished", (e) => scripts.has(e.requestId) && (seen.js += e.encodedDataLength));
  page.on("request", (r) => new URL(r.url()).searchParams.has("_rsc") && seen.rsc.push(new URL(r.url()).pathname));
  await page.goto(base + url, { waitUntil: "load" });
  const fcp = await page.evaluate(() => performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0);
  await page.waitForLoadState("networkidle");
  return { page, context, seen, fcp };
}

/** From the tap to the first frame with the shape of the next page, and to the page itself. */
async function tap(page, selector, to) {
  await page.evaluate((to) => {
    window.result = new Promise((done) => {
      document.addEventListener(
        "click",
        () => {
          const start = performance.now();
          let shape = 0;
          const look = () => {
            const now = performance.now() - start;
            const skeleton = document.querySelector("[data-slot=screen-skeleton]");
            if (!shape && skeleton && getComputedStyle(skeleton).opacity > 0.5) shape = now;
            if (location.pathname === to) done({ shape: shape || now, ready: now });
            else requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        },
        { capture: true, once: true }
      );
    });
  }, to);
  await page.locator(selector).filter({ visible: true }).first().tap();
  return page.evaluate(() => window.result);
}

const probe = await open(bases[0], "/");
const quote = await probe.page.locator("li[data-id] a").nth(8).getAttribute("href");
await probe.context.close();

const PAGES = ["/", "/nueva", "/precios", "/negocio", quote];
const tab = (href) => `nav a[href="${href}"]`;
const TAPS = [
  ["/", tab("/precios"), "/precios"],
  ["/precios", tab("/negocio"), "/negocio"],
  ["/negocio", tab("/"), "/"],
  ["/", `li[data-id] a[href="${quote}"]`, quote],
  [quote, '[data-slot=topbar] a[href="/"]', "/"],
  ["/", 'a[href="/nueva"]', "/nueva"],
];
const name = (p) => (p === quote ? "/cotizacion/[id]" : p);
const results = new Map(bases.map((b) => [b, {}]));
const add = (base, key, value) => (results.get(base)[key] ??= []).push(value);

for (let i = 0; i < REPS; i++) {
  for (const base of i % 2 ? [...bases].reverse() : bases) {
    for (const p of PAGES) {
      for (const saveData of [true, false]) {
        const { context, seen, fcp } = await open(base, p, { saveData });
        const label = `${name(p)} · ${saveData ? "data saver" : "with prefetch"}`;
        add(base, `${label}: JS (KB)`, seen.js / 1024);
        add(base, `${label}: first paint (ms)`, fcp);
        add(base, `${label}: pages requested`, seen.rsc.length);
        add(base, `${label}: requested twice`, seen.rsc.length - new Set(seen.rsc).size);
        await context.close();
      }
    }
    for (const saveData of [false, true]) {
      for (const [from, selector, to] of TAPS) {
        const { page, context } = await open(base, from, { saveData });
        const { shape, ready } = await tap(page, selector, to);
        const label = `${name(from)} → ${name(to)} · ${saveData ? "not prefetched" : "prefetched"}`;
        add(base, `${label}: shape (ms)`, shape);
        add(base, `${label}: ready (ms)`, ready);
        await context.close();
      }
    }
  }
}
await browser.close();

console.log(`| Measurement | ${bases.join(" | ")} |`);
console.log(`|---|${bases.map(() => "---|").join("")}`);
for (const key of Object.keys(results.get(bases[0])))
  console.log(`| ${key} | ${bases.map((b) => Math.round(median(results.get(b)[key]) * 100) / 100).join(" | ")} |`);
