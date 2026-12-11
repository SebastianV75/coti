// Mide la compresión de fotos en Chromium con CPU 4x más lenta (celular de gama media):
// la función original de NewQuoteClient contra lib/client/compress-image.ts.
// Con BASE_URL también sube 1 foto por 4G lento a esa instancia.
// Uso: [BASE_URL=http://localhost:3204] PERF_TOOLS=<carpeta con node_modules/puppeteer-core> node scripts/perf/compress-bench.mjs <foto.jpg>
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const require = createRequire(path.join(process.env.PERF_TOOLS ?? process.cwd(), "x.js"));
const puppeteer = require("puppeteer-core");
const photo = readFileSync(process.argv[2]);

/** Inserta un APP1/EXIF con Orientation=6 (girar 90°) justo tras el SOI. */
function withOrientation6(jpeg) {
  const tiff = Buffer.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0]);
  const body = Buffer.concat([Buffer.from("Exif\0\0", "binary"), tiff]);
  const head = Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255]);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}

const newModule = ts.transpileModule(readFileSync("lib/client/compress-image.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;

const oldFn = `
async function compressOld(file) {
  if (!file.type.startsWith("image/")) return file;
  const bitmap = await createImageBitmap(file);
  const max = 1600;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  if (!blob) return file;
  return new File([blob], file.name.replace(/\\.\\w+$/, "") + ".jpg", { type: "image/jpeg" });
}`;

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
});
const page = await browser.newPage();
await page.goto("about:blank");
const cdp = await page.createCDPSession();
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

const run = (name, src, call, bytes) =>
  page.evaluate(
    async ({ src, call, bytes }) => {
      const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
      const mod = await import(url);
      const files = bytes.map((b, i) => new File([new Uint8Array(b)], `f${i}.jpg`, { type: "image/jpeg" }));
      let blocked = 0;
      const obs = new PerformanceObserver((l) => l.getEntries().forEach((e) => (blocked += Math.max(0, e.duration - 50))));
      obs.observe({ entryTypes: ["longtask"] });
      const t = performance.now();
      const out = await (0, eval)(`(async (mod, files) => { ${call} })`)(mod, files);
      const ms = performance.now() - t;
      await new Promise((r) => setTimeout(r, 100));
      obs.disconnect();
      const dims = await Promise.all(out.map(async (f) => { const b = await createImageBitmap(f); const d = `${b.width}x${b.height}`; b.close(); return d; }));
      return { ms: Math.round(ms), blocked: Math.round(blocked), sizes: out.map((f) => Math.round(f.size / 1024)), dims };
    },
    { src, call, bytes }
  );

const bytes = [[...photo], [...photo], [...photo]];
const oldSrc = oldFn + "\nexport const run = compressOld;";
const old = await run("antes", oldSrc, "return Promise.all(files.map(mod.run));", bytes);
const nuevo = await run("después", newModule, "return mod.compressImages(files);", bytes);
const rot = await run("exif", newModule, "return mod.compressImages(files);", [[...withOrientation6(photo)]]);

// Subida real de 1 foto por "4G lento" (Lighthouse: 1,6 Mb/s bajada, 750 Kb/s subida, 150 ms) contra la app.
const base = process.env.BASE_URL;
let uploads = null;
if (base) {
  await page.goto(`${base}/precios`);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8,
  });
  const upload = (bytes) =>
    page.evaluate(async (bytes) => {
      const form = new FormData();
      form.append("photos", new File([new Uint8Array(bytes)], "foto.jpg", { type: "image/jpeg" }));
      form.append("note", "Pintar sala de 20 m2");
      const t = performance.now();
      const res = await fetch("/api/quotes", { method: "POST", body: form });
      await res.arrayBuffer();
      return { status: res.status, s: Math.round((performance.now() - t) / 100) / 10 };
    }, bytes);
  uploads = {
    original: await upload([...photo]),
    nueva: await upload([...Buffer.alloc(nuevo.sizes[0] * 1024, 7)]),
  };
}
await browser.close();

console.log(`Entrada: 3 fotos de ${(photo.length / 1048576).toFixed(1)} MB (CPU 4x más lenta)`);
console.log("antes   ", JSON.stringify(old));
console.log("después ", JSON.stringify(nuevo));
if (uploads) console.log("subida de 1 foto por 4G lento (s):", JSON.stringify(uploads));
console.log("con EXIF orientación 6 (debe salir vertical):", JSON.stringify(rot));
