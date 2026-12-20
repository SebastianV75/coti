// Measures the backend with a real account against a production build in demo mode.
//
// 1. Postgres from `docker compose up -d` and an empty database:  docker exec coti-db-1 psql -U coti -c "create database coti_perf"
// 2. Mail receiver:        node e2e/mail-server.mjs 4311 4312
// 3. Server:               pnpm build && DATABASE_URL=postgres://coti:coti@127.0.0.1:5433/coti_perf \
//                          SMTP_URL=smtp://127.0.0.1:4311 COTI_CORREO_DE="Coti <c@ejemplo.mx>" COTI_MODO_DEMO=true \
//                          COTI_URL_PUBLICA=http://localhost:3311 COTI_TRUST_PROXY=false COTI_RATE_READ=100000/60 \
//                          COTI_RATE_PAGE=100000/60 COTI_RATE_WRITE=100000/60 COTI_RATE_CREATE=1000/60 \
//                          COTI_RATE_ACCESS=1000/60 pnpm exec next start -p 3311
// 4. Measurement:          node scripts/perf/backend-bench.mjs http://localhost:3311 http://localhost:4312 [quotes=300] [runs=50000]
//
// Seeds (once) N quotes by copying one built by the app, and M old agent runs
// (a year of use) for the spending limit. Prints 1st request, median and p95 in ms, and bytes.
import { readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import pg from "pg";

const [base = "http://localhost:3311", mailUrl = "http://localhost:4312"] = process.argv.slice(2);
const N = Number(process.argv[4] ?? 300);
const M = Number(process.argv[5] ?? 50_000);
const REPS = Number(process.env.REPS ?? 40);
const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://coti:coti@127.0.0.1:5433/coti_perf";
const EMAIL = "perf@ejemplo.mx";
const headers = { Origin: base };
let cookie = "";

const stat = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { median: at(0.5), p95: at(0.95) };
};

async function api(path, init = {}) {
  const res = await fetch(base + path, { ...init, headers: { ...headers, cookie, ...(init.headers ?? {}) }, redirect: "manual" });
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  return res;
}

// The session is reused between runs: the app limits the codes per email.
const SESSION = path.join(os.tmpdir(), "coti-perf-session.txt");

async function signIn() {
  cookie = await readFile(SESSION, "utf8").catch(() => "");
  if (cookie && (await api("/api/quotes")).status !== 401) return;
  const lastSubject = async () => (await (await fetch(`${mailUrl}/last?to=${encodeURIComponent(EMAIL)}`)).json())?.subject ?? "";
  // The receiver keeps earlier emails: wait for one different from the last one it already had.
  const before = await lastSubject();
  await api("/api/acceso/codigo", { method: "POST", body: JSON.stringify({ email: EMAIL }), headers: { "content-type": "application/json" } });
  let code = "";
  for (let i = 0; i < 50 && !code; i++) {
    const subject = await lastSubject();
    code = subject !== before ? /\d{6}/.exec(subject)?.[0] ?? "" : "";
    if (!code) await new Promise((r) => setTimeout(r, 200));
  }
  const res = await api("/api/acceso/entrar", { method: "POST", body: JSON.stringify({ email: EMAIL, code }), headers: { "content-type": "application/json" } });
  if (!res.ok) throw new Error(`sign in: HTTP ${res.status} ${await res.text()}`);
  await writeFile(SESSION, cookie, { mode: 0o600 });
}

async function seed(db) {
  const business = {
    name: "Pinturas Medición", contactName: "Ana", phone: "33 3615 2048", city: "Guadalajara, Jalisco",
    industry: "", rfc: "", email: "", validityDays: 15, depositPct: 50,
    paymentTerms: "Anticipo del 50% para arrancar; el resto al terminar.", warranty: "12 meses en mano de obra.",
    bank: "BBVA", clabe: "032180000118359719", accountHolder: "",
  };
  let res = await api("/api/negocio", { method: "PUT", body: JSON.stringify(business), headers: { "content-type": "application/json" } });
  if (!res.ok) throw new Error(`business: ${res.status}`);
  const { rows: [n] } = await db.query(`select n.id, (select count(*) from concepts c where c.business_id = n.id)::int as concepts,
     (select count(*) from quotes q where q.business_id = n.id)::int as quotes from businesses n join "user" u on u.id = n.user_id where u.email = $1`, [EMAIL]);
  if (!n.concepts) {
    const { CATALOG } = await import("../../lib/catalog.ts").catch(() => ({ CATALOG: null }));
    const concepts = (CATALOG ?? []).map(({ category, concept, unit, price, cost }) => ({ category, concept, unit, price, ...(cost ? { cost } : {}) }));
    res = await api("/api/bienvenida", { method: "POST", body: JSON.stringify({ concepts }), headers: { "content-type": "application/json" } });
    if (!res.ok) throw new Error(`onboarding: ${res.status} ${await res.text()}`);
  }
  if (n.quotes < N) {
    // A real quote built by the app (demo mode) is the template.
    const form = new FormData();
    form.append("note", "Juan Pérez, 33 1234 5678, pintar sala de 4 por 5 metros y dos recámaras de 3 por 3, resanar grietas y aplicar sellador. Calle Morelos 120, centro. La semana que entra.");
    res = await api("/api/quotes", { method: "POST", body: form });
    if (!res.ok) throw new Error(`POST /api/quotes: ${res.status} ${await res.text()}`);
    const { quote } = await res.json();
    const statuses = ["draft", "sent", "sent", "accepted", "deposit_paid", "lost"];
    await db.query(
      `insert into quotes (id, business_id, folio, status, created_at, sent_at, follow_up_at, client, job, items, steps, missing,
         subtotal, iva, total, deposit, transcript, message, photos, origin)
       select gen_random_uuid()::text, q.business_id, 'P-' || ($3::int + g), (array[${statuses.map((e) => `'${e}'`).join(",")}])[1 + g % ${statuses.length}],
         now() - (g || ' hours')::interval, now() - (g || ' hours')::interval, now() + interval '2 days', q.client, q.job, q.items, q.steps, q.missing,
         q.subtotal, q.iva, q.total, q.deposit, q.transcript, q.message, q.photos, q.origin
       from quotes q, generate_series(1, $2) g where q.id = $1`,
      [quote.id, N - n.quotes - 1, n.quotes]
    );
  }
  const { rows: [c] } = await db.query("select count(*)::int as n from runs");
  if (c.n < M) {
    await db.query(
      `insert into runs (business_id, created_at) select $1, now() - interval '2 days' - (g || ' minutes')::interval from generate_series(1, $2) g`,
      [n.id, M - c.n]
    );
  }
}

async function measure(label, fn, n = REPS) {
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
  const r = xs.length ? stat(xs) : { median: first, p95: first };
  console.log(
    `${label.padEnd(40)} ${String(Math.round(bytes / 1024)).padStart(5)} KB · 1st ${first.toFixed(0).padStart(5)} · median ${r.median.toFixed(1).padStart(6)} · p95 ${r.p95.toFixed(1).padStart(6)}`
  );
}

const db = new pg.Client({ connectionString: DATABASE_URL });
await db.connect();
await signIn();
await seed(db);

const { quotes } = await (await api("/api/quotes")).json();
const id = quotes.find((q) => q.status === "sent").id;
const { rows: [size] } = await db.query("select count(*)::int n, avg(pg_column_size(c.*))::int row, avg(pg_column_size(c.steps))::int steps from quotes c");
console.log(`${quotes.length} quotes in the list · ${size.n} in the database · average row ${size.row} B (steps ${size.steps} B)`);

await measure("GET /api/quotes", () => api("/api/quotes"));
await measure("GET / (dashboard)", () => api("/"));
await measure("GET /cotizacion/[id]", () => api(`/cotizacion/${id}`));
await measure("GET /pagar/[id]", () => api(`/pagar/${id}`));
await measure("GET /api/quotes/[id]/pdf", () => api(`/api/quotes/${id}/pdf`));
await measure("GET /precios", () => api("/precios"));
await measure("PATCH /api/quotes/[id] (postpone)", () =>
  api(`/api/quotes/${id}`, { method: "PATCH", body: JSON.stringify({ postponeDays: 2 }), headers: { "content-type": "application/json" } })
);
await measure(
  "POST /api/quotes (demo, note)",
  () => {
    const form = new FormData();
    form.append("note", "Pintar recámara de 3 por 4, Laura 33 1111 2222");
    return api("/api/quotes", { method: "POST", body: form });
  },
  Number(process.env.REPS_POST ?? 8)
);

// The spending limit query, straight on the database, with the plan Postgres chose.
const t = performance.now();
for (let i = 0; i < 20; i++) {
  await db.query("select business_id, created_at from runs where created_at > now() - interval '1 day' order by created_at");
}
console.log(`spending limit (query, ${M} old runs): ${((performance.now() - t) / 20).toFixed(2)} ms per query`);
const plan = await db.query("explain select business_id, created_at from runs where created_at > now() - interval '1 day' order by created_at");
console.log(plan.rows.map((r) => "  " + r["QUERY PLAN"]).join("\n"));
await db.end();
