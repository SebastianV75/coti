// Measures server times (median and p95 in ms) against an instance in demo mode.
// Usage: node scripts/perf/server-times.mjs <baseUrl> <photo.jpg> [repetitions=15]
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3204";
const photoPath = process.argv[3];
const reps = Number(process.argv[4] ?? 15);

const stat = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { median: at(0.5), p95: at(0.95), min: s[0] };
};

async function time(label, fn, n = reps) {
  const xs = [];
  let first = 0;
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    const res = await fn(i);
    const body = await res.arrayBuffer();
    const ms = performance.now() - t;
    if (!res.ok) throw new Error(`${label}: HTTP ${res.status}`);
    if (i === 0) first = ms;
    else xs.push(ms);
    if (i === 0) label += ` (${(body.byteLength / 1024).toFixed(0)} KB)`;
  }
  const r = stat(xs);
  console.log(
    `${label.padEnd(44)} 1st ${first.toFixed(0).padStart(5)} · median ${r.median.toFixed(1).padStart(7)} · p95 ${r.p95.toFixed(1).padStart(7)}`
  );
}

const list = await (await fetch(`${base}/api/quotes`)).json();
const id = list.quotes[0].id;

await time("GET /api/quotes (dashboard JSON)", () => fetch(`${base}/api/quotes`));
await time("GET / (dashboard SSR)", () => fetch(`${base}/`));
await time("GET /cotizacion/[id]", () => fetch(`${base}/cotizacion/${id}`));
await time("GET /api/quotes/[id]/pdf", () => fetch(`${base}/api/quotes/${id}/pdf`));
if (photoPath) {
  const photo = readFileSync(photoPath);
  await time(
    `POST /api/quotes (1 photo ${(photo.length / 1048576).toFixed(1)} MB)`,
    () => {
      const form = new FormData();
      form.append("photos", new File([photo], "photo.jpg", { type: "image/jpeg" }));
      form.append("note", "Pintar sala de 20 m2");
      return fetch(`${base}/api/quotes`, { method: "POST", body: form });
    },
    Math.min(reps, 6)
  );
}
