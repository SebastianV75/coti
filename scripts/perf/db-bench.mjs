// Mide listQuotes/getQuote con N cotizaciones. Uso: node --experimental-strip-types scripts/perf/db-bench.mjs <db.ts> <carpeta-datos>
const [, , mod, dir] = process.argv;
process.env.COTI_DATA_DIR = dir;
const db = await import(mod);
await db.listQuotes(); // calienta
const N = 300;
let t = performance.now();
for (let i = 0; i < N; i++) await db.listQuotes();
const list = (performance.now() - t) / N;
t = performance.now();
for (let i = 0; i < N; i++) await db.getQuote("perf-150");
const get = (performance.now() - t) / N;
console.log(`listQuotes ${list.toFixed(2)} ms · getQuote ${get.toFixed(2)} ms (media de ${N} llamadas)`);
