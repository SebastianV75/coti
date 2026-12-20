// Mide el backend con una cuenta real contra un build de producción en modo demo.
//
// 1. Postgres de `docker compose up -d` y una base vacía:  docker exec coti-db-1 psql -U coti -c "create database coti_perf"
// 2. Receptor de correo:   node e2e/mail-server.mjs 4311 4312
// 3. Servidor:             pnpm build && DATABASE_URL=postgres://coti:coti@127.0.0.1:5433/coti_perf \
//                          SMTP_URL=smtp://127.0.0.1:4311 COTI_CORREO_DE="Coti <c@ejemplo.mx>" COTI_MODO_DEMO=true \
//                          COTI_URL_PUBLICA=http://localhost:3311 COTI_TRUST_PROXY=false COTI_RATE_READ=100000/60 \
//                          COTI_RATE_PAGE=100000/60 COTI_RATE_WRITE=100000/60 COTI_RATE_CREATE=1000/60 \
//                          COTI_RATE_ACCESS=1000/60 pnpm exec next start -p 3311
// 4. Medición:             node scripts/perf/backend-bench.mjs http://localhost:3311 http://localhost:4312 [cotizaciones=300] [corridas=50000]
//
// Siembra (una vez) N cotizaciones copiando una armada por la app, y M corridas viejas del agente
// (un año de uso) para el tope de gasto. Imprime 1ª petición, mediana y p95 en ms, y bytes.
import { readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import pg from "pg";

const [base = "http://localhost:3311", correoUrl = "http://localhost:4312"] = process.argv.slice(2);
const N = Number(process.argv[4] ?? 300);
const M = Number(process.argv[5] ?? 50_000);
const REPS = Number(process.env.REPS ?? 40);
const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://coti:coti@127.0.0.1:5433/coti_perf";
const CORREO = "perf@ejemplo.mx";
const headers = { Origin: base };
let cookie = "";

const stat = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { mediana: at(0.5), p95: at(0.95) };
};

async function api(path, init = {}) {
  const res = await fetch(base + path, { ...init, headers: { ...headers, cookie, ...(init.headers ?? {}) }, redirect: "manual" });
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  return res;
}

// La sesión se reutiliza entre corridas: la app limita los códigos por correo.
const SESION = path.join(os.tmpdir(), "coti-perf-sesion.txt");

async function entrar() {
  cookie = await readFile(SESION, "utf8").catch(() => "");
  if (cookie && (await api("/api/quotes")).status !== 401) return;
  const ultimo = async () => (await (await fetch(`${correoUrl}/ultimo?para=${encodeURIComponent(CORREO)}`)).json())?.asunto ?? "";
  // El receptor guarda los correos anteriores: se espera uno distinto al último que ya había.
  const antes = await ultimo();
  await api("/api/acceso/codigo", { method: "POST", body: JSON.stringify({ correo: CORREO }), headers: { "content-type": "application/json" } });
  let codigo = "";
  for (let i = 0; i < 50 && !codigo; i++) {
    const asunto = await ultimo();
    codigo = asunto !== antes ? /\d{6}/.exec(asunto)?.[0] ?? "" : "";
    if (!codigo) await new Promise((r) => setTimeout(r, 200));
  }
  const res = await api("/api/acceso/entrar", { method: "POST", body: JSON.stringify({ correo: CORREO, codigo }), headers: { "content-type": "application/json" } });
  if (!res.ok) throw new Error(`entrar: HTTP ${res.status} ${await res.text()}`);
  await writeFile(SESION, cookie, { mode: 0o600 });
}

async function sembrar(db) {
  const negocio = {
    nombre: "Pinturas Medición", responsable: "Ana", telefono: "33 3615 2048", ciudad: "Guadalajara, Jalisco",
    giro: "", rfc: "", correo: "", vigenciaDias: 15, anticipoPct: 50,
    condicionesPago: "Anticipo del 50% para arrancar; el resto al terminar.", garantia: "12 meses en mano de obra.",
    banco: "BBVA", clabe: "032180000118359719", titular: "",
  };
  let res = await api("/api/negocio", { method: "PUT", body: JSON.stringify(negocio), headers: { "content-type": "application/json" } });
  if (!res.ok) throw new Error(`negocio: ${res.status}`);
  const { rows: [n] } = await db.query(`select n.id, (select count(*) from conceptos c where c.negocio_id = n.id)::int as conceptos,
     (select count(*) from cotizaciones q where q.negocio_id = n.id)::int as cotizaciones from negocios n join "user" u on u.id = n.user_id where u.email = $1`, [CORREO]);
  if (!n.conceptos) {
    const { CATALOG } = await import("../../lib/catalog.ts").catch(() => ({ CATALOG: null }));
    const conceptos = (CATALOG ?? []).map(({ categoria, concepto, unidad, precio, costo }) => ({ categoria, concepto, unidad, precio, ...(costo ? { costo } : {}) }));
    res = await api("/api/bienvenida", { method: "POST", body: JSON.stringify({ conceptos }), headers: { "content-type": "application/json" } });
    if (!res.ok) throw new Error(`bienvenida: ${res.status} ${await res.text()}`);
  }
  if (n.cotizaciones < N) {
    // Una cotización real armada por la app (modo demo) sirve de molde.
    const form = new FormData();
    form.append("note", "Juan Pérez, 33 1234 5678, pintar sala de 4 por 5 metros y dos recámaras de 3 por 3, resanar grietas y aplicar sellador. Calle Morelos 120, centro. La semana que entra.");
    res = await api("/api/quotes", { method: "POST", body: form });
    if (!res.ok) throw new Error(`POST /api/quotes: ${res.status} ${await res.text()}`);
    const { quote } = await res.json();
    const estados = ["borrador", "enviada", "enviada", "aceptada", "anticipo_pagado", "perdida"];
    await db.query(
      `insert into cotizaciones (id, negocio_id, folio, status, created_at, enviada_at, follow_up_at, cliente, trabajo, items, steps, faltantes,
         subtotal, iva, total, anticipo, transcripcion, mensaje, fotos, origen)
       select gen_random_uuid()::text, q.negocio_id, 'P-' || ($3::int + g), (array[${estados.map((e) => `'${e}'`).join(",")}])[1 + g % ${estados.length}],
         now() - (g || ' hours')::interval, now() - (g || ' hours')::interval, now() + interval '2 days', q.cliente, q.trabajo, q.items, q.steps, q.faltantes,
         q.subtotal, q.iva, q.total, q.anticipo, q.transcripcion, q.mensaje, q.fotos, q.origen
       from cotizaciones q, generate_series(1, $2) g where q.id = $1`,
      [quote.id, N - n.cotizaciones - 1, n.cotizaciones]
    );
  }
  const { rows: [c] } = await db.query("select count(*)::int as n from corridas");
  if (c.n < M) {
    await db.query(
      `insert into corridas (negocio_id, created_at) select $1, now() - interval '2 days' - (g || ' minutes')::interval from generate_series(1, $2) g`,
      [n.id, M - c.n]
    );
  }
}

async function medir(label, fn, n = REPS) {
  const xs = [];
  let first = 0;
  let bytes = 0;
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    const res = await fn(i);
    const body = await res.arrayBuffer();
    const ms = performance.now() - t;
    if (!res.ok && res.status !== 304) throw new Error(`${label}: HTTP ${res.status}`);
    if (i === 0) {
      first = ms;
      bytes = body.byteLength;
    } else xs.push(ms);
  }
  const r = xs.length ? stat(xs) : { mediana: first, p95: first };
  console.log(
    `${label.padEnd(40)} ${String(Math.round(bytes / 1024)).padStart(5)} KB · 1ª ${first.toFixed(0).padStart(5)} · mediana ${r.mediana.toFixed(1).padStart(6)} · p95 ${r.p95.toFixed(1).padStart(6)}`
  );
}

const db = new pg.Client({ connectionString: DATABASE_URL });
await db.connect();
await entrar();
await sembrar(db);

const { quotes } = await (await api("/api/quotes")).json();
const id = quotes.find((q) => q.status === "enviada").id;
const { rows: [tam] } = await db.query("select count(*)::int n, avg(pg_column_size(c.*))::int fila, avg(pg_column_size(c.steps))::int steps from cotizaciones c");
console.log(`${quotes.length} cotizaciones en la lista · ${tam.n} en la base · fila media ${tam.fila} B (steps ${tam.steps} B)`);

await medir("GET /api/quotes", () => api("/api/quotes"));
await medir("GET / (tablero)", () => api("/"));
await medir("GET /cotizacion/[id]", () => api(`/cotizacion/${id}`));
await medir("GET /pagar/[id]", () => api(`/pagar/${id}`));
await medir("GET /api/quotes/[id]/pdf", () => api(`/api/quotes/${id}/pdf`));
await medir("GET /precios", () => api("/precios"));
await medir("PATCH /api/quotes/[id] (posponer)", () =>
  api(`/api/quotes/${id}`, { method: "PATCH", body: JSON.stringify({ posponerDias: 2 }), headers: { "content-type": "application/json" } })
);
await medir(
  "POST /api/quotes (demo, nota)",
  () => {
    const form = new FormData();
    form.append("note", "Pintar recámara de 3 por 4, Laura 33 1111 2222");
    return api("/api/quotes", { method: "POST", body: form });
  },
  Number(process.env.REPS_POST ?? 8)
);

// La consulta del tope de gasto, directa en la base, con el plan que eligió Postgres.
const t = performance.now();
for (let i = 0; i < 20; i++) {
  await db.query("select negocio_id, created_at from corridas where created_at > now() - interval '1 day' order by created_at");
}
console.log(`tope de gasto (consulta, ${M} corridas viejas): ${((performance.now() - t) / 20).toFixed(2)} ms por consulta`);
const plan = await db.query("explain select negocio_id, created_at from corridas where created_at > now() - interval '1 day' order by created_at");
console.log(plan.rows.map((r) => "  " + r["QUERY PLAN"]).join("\n"));
await db.end();
